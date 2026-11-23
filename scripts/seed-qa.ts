// Adds a handful of demo records for the pilot and the QA round: six work days of "DA Admin" in the
// three test stores, with sales, Data Traffic, stock counts, two stock visits of "SPV Admin" and
// three scorecards. Run `pnpm pilot:update -- --apply` first (it creates the accounts and stores).
//   pnpm seed:qa
// Everything is flagged as demo data and goes with `pnpm purge:dummy` when the pilot ends. It does
// nothing when DA Admin already has work days, so it is safe to run twice.
import postgres from 'postgres';
import { createDb } from '../src/server/db/client';
import { seedQa } from '../src/server/seed/qa';

const url = process.env.DATABASE_URL;
if (!url) {
  process.stderr.write('seed:qa: DATABASE_URL is not set\n');
  process.exit(1);
}

const sql = postgres(url, { max: 2, onnotice: () => {} });
try {
  const summary = await seedQa(createDb(sql));
  if (summary.skipped) {
    process.stdout.write(`seed:qa: nothing added (${summary.reason})\n`);
  } else {
    process.stdout.write(`seed:qa: ${JSON.stringify(summary)}\n`);
    process.stdout.write(
      'Remove it all later with: pnpm purge:dummy (check first with --dry-run)\n',
    );
  }
} finally {
  await sql.end({ timeout: 5 });
}
