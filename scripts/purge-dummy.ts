// Removes all demo data (is_dummy) and nothing else. Runs as the schema owner because the
// application role may not delete sales, work days or audit entries.
//   pnpm purge:dummy [-- --dry-run]
import postgres from 'postgres';
import { purgeDummy } from '../src/server/seed/purge';

const url = process.env.MIGRATOR_DATABASE_URL;
if (!url) {
  process.stderr.write('purge:dummy: MIGRATOR_DATABASE_URL is not set (see .env.example)\n');
  process.exit(1);
}
const dryRun = process.argv.includes('--dry-run');
const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  const summary = await purgeDummy(sql, { dryRun });
  process.stdout.write(
    `purge:dummy${dryRun ? ' (dry run, nothing deleted)' : ''}: ${JSON.stringify(summary)}\n`,
  );
} finally {
  await sql.end({ timeout: 5 });
}
