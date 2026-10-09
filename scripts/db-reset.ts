// DESTRUCTIVE. Drops every table in the application database and rebuilds it from the migrations.
// Development and test databases only.
//   pnpm db:reset
import { readFileSync } from 'node:fs';
import postgres from 'postgres';
import { runMigrations } from '../src/server/db/migrate';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', 'db']);

function fail(message: string): never {
  process.stderr.write(`db:reset: ${message}\n`);
  process.exit(1);
}

if (process.env.NODE_ENV === 'production') fail('refusing to run with NODE_ENV=production');

const url = process.env.MIGRATOR_DATABASE_URL;
if (!url) fail('MIGRATOR_DATABASE_URL is not set (see .env.example)');

const target = new URL(url);
if (!LOCAL_HOSTS.has(target.hostname) && !process.argv.includes('--force-remote')) {
  fail(
    `refusing to reset a non local database (${target.hostname}). Pass --force-remote to override`,
  );
}

process.stdout.write(
  `db:reset: resetting database "${target.pathname.slice(1)}" on ${target.hostname}:${target.port || 5432}\n`,
);

// The same schema level grants the container applies on first start (single source of truth).
const bootstrap = readFileSync('docker/db/init/schema-bootstrap.psql', 'utf8');

const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  await sql.unsafe('DROP SCHEMA IF EXISTS drizzle CASCADE');
  await sql.unsafe('DROP SCHEMA IF EXISTS public CASCADE');
  await sql.unsafe('CREATE SCHEMA public');
  await sql.unsafe(bootstrap);
} finally {
  await sql.end({ timeout: 5 });
}

await runMigrations(url);
process.stdout.write('db:reset: done, schema rebuilt from migrations\n');
