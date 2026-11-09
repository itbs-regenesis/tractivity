// Builds the database for the load and speed tests: "tractivity_load" on the development PostgreSQL,
// with a year of demo history (365 days by default), and writes ready made sessions for the demo
// accounts to .load/sessions.json so a test can skip signing in (and the two factor code).
//   pnpm load:prepare [-- --days 365]
// It refuses anything that is not on this machine. The sessions file holds live tokens of a
// throwaway database: it is git-ignored and must never leave this folder.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import postgres from 'postgres';
import { createSession } from '../../src/server/auth/sessions';
import { createDb } from '../../src/server/db/client';
import { runMigrations } from '../../src/server/db/migrate';
import { users } from '../../src/server/db/schema';
import { seedDummy } from '../../src/server/seed/dummy';

const DB = 'tractivity_load';
const host = process.env.E2E_DB_HOST ?? '127.0.0.1:5432';
const admin = process.env.E2E_ADMIN_URL ?? `postgres://postgres:postgres_dev@${host}/postgres`;
const adminInside = admin.replace(/\/[^/]*$/, `/${DB}`);
const appUrl = `postgres://tractivity_app:tractivity_app_dev@${host}/${DB}`;
const migratorUrl = `postgres://tractivity_migrator:tractivity_migrator_dev@${host}/${DB}`;

for (const url of [admin, appUrl, migratorUrl]) {
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(new URL(url).hostname)) {
    throw new Error('load:prepare: refusing to rebuild a database that is not on this machine');
  }
}
const daysIndex = process.argv.indexOf('--days');
const days = daysIndex >= 0 ? Number(process.argv[daysIndex + 1]) : 365;
if (!Number.isInteger(days) || days < 1 || days > 1500) throw new Error('--days: 1 to 1500');

const root = postgres(admin, { max: 1, onnotice: () => {} });
try {
  await root.unsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await root.unsafe(`CREATE DATABASE ${DB} OWNER tractivity_migrator`);
  await root.unsafe(`REVOKE ALL ON DATABASE ${DB} FROM PUBLIC`);
  await root.unsafe(`GRANT CONNECT ON DATABASE ${DB} TO tractivity_app`);
} finally {
  await root.end({ timeout: 5 });
}
const inside = postgres(adminInside, { max: 1, onnotice: () => {} });
try {
  await inside.unsafe(readFileSync('docker/db/init/schema-bootstrap.psql', 'utf8'));
} finally {
  await inside.end({ timeout: 5 });
}
await runMigrations(migratorUrl);

const sql = postgres(appUrl, { max: 4, onnotice: () => {} });
try {
  const db = createDb(sql);
  const started = Date.now();
  const summary = await seedDummy(db, { days, fastPasswords: true });
  process.stdout.write(
    `load:prepare: ${days} days in ${Math.round((Date.now() - started) / 1000)} s ${JSON.stringify(summary)}\n`,
  );

  const sessions: Record<string, string> = {};
  for (const user of await db.select({ id: users.id, username: users.username }).from(users)) {
    const { token } = await createSession(db, {
      userId: user.id,
      userAgent: 'load-test',
      ip: null,
      now: new Date(),
    });
    sessions[user.username] = token;
  }
  mkdirSync('.load', { recursive: true });
  writeFileSync('.load/sessions.json', JSON.stringify(sessions));
  process.stdout.write(
    `load:prepare: ${Object.keys(sessions).length} sessions in .load/sessions.json\n`,
  );
} finally {
  await sql.end({ timeout: 5 });
}
