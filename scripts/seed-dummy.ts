// Loads demo data: 10 BAs, 1 SPV, 2 Managers, 10 regions, 90 days of history, KPIs and anomalies.
// Everything is marked is_dummy; `pnpm purge:dummy` removes exactly that.
//   pnpm seed:dummy [-- --reset] [--days 365]
// For a speed test, load a long history into a separate database (pnpm load:prepare does it).
// The demo accounts share the password in src/server/seed/dummy.ts and a fixed two factor secret.
// They are for development only: never load them on the production server.
import postgres from 'postgres';
import { createDb } from '../src/server/db/client';
import { DUMMY_PASSWORD, DUMMY_TOTP_SECRET, seedDummy } from '../src/server/seed/dummy';
import { purgeDummy } from '../src/server/seed/purge';

const url = process.env.DATABASE_URL;
const migratorUrl = process.env.MIGRATOR_DATABASE_URL;
if (!url) {
  process.stderr.write('seed:dummy: DATABASE_URL is not set (see .env.example)\n');
  process.exit(1);
}
if (process.env.NODE_ENV === 'production' && !process.argv.includes('--force-remote')) {
  // the Docker images run with NODE_ENV=production, and there the database host is just "db"
  process.stderr.write(
    'seed:dummy: refusing to load demo accounts with NODE_ENV=production. Pass --force-remote if you mean it.\n',
  );
  process.exit(1);
}
const host = new URL(url).hostname;
const local = ['localhost', '127.0.0.1', '::1', '[::1]', 'db'].includes(host);
if (!local && !process.argv.includes('--force-remote')) {
  process.stderr.write(
    `seed:dummy: refusing to load demo accounts into ${host}. Pass --force-remote if you mean it.\n`,
  );
  process.exit(1);
}

if (process.argv.includes('--reset')) {
  if (!migratorUrl) {
    process.stderr.write('seed:dummy: --reset needs MIGRATOR_DATABASE_URL\n');
    process.exit(1);
  }
  const owner = postgres(migratorUrl, { max: 1, onnotice: () => {} });
  try {
    process.stdout.write(
      `seed:dummy: removed old demo data ${JSON.stringify(await purgeDummy(owner))}\n`,
    );
  } finally {
    await owner.end({ timeout: 5 });
  }
}

const daysIndex = process.argv.indexOf('--days');
const days = daysIndex >= 0 ? Number(process.argv[daysIndex + 1]) : 90;
if (!Number.isInteger(days) || days < 1 || days > 1500) {
  process.stderr.write('seed:dummy: --days needs a whole number from 1 to 1500\n');
  process.exit(1);
}

const sql = postgres(url, { max: 4, onnotice: () => {} });
try {
  const summary = await seedDummy(createDb(sql), { days });
  process.stdout.write(`seed:dummy: ${JSON.stringify(summary)}\n`);
  process.stdout.write(
    `Accounts: manager1, manager2, spv1, ba01 to ba10. Password: ${DUMMY_PASSWORD}\nTwo factor secret for manager and spv accounts: ${DUMMY_TOTP_SECRET}\n`,
  );
} finally {
  await sql.end({ timeout: 5 });
}
