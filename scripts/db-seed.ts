// Loads demo data through the application's services. Refuses to run in production.
//   pnpm db:seed               base data plus 60 days of history
//   pnpm db:seed --no-history  base data only (what the end to end tests use)
import postgres from 'postgres';
import { createDb } from '../src/server/db/client';
import { seedBase } from '../src/server/seed/base';
import { seedHistory } from '../src/server/seed/history';

if (process.env.NODE_ENV === 'production' && !process.argv.includes('--force-demo')) {
  process.stderr.write(
    'db:seed: refusing to load demo data with NODE_ENV=production (use --force-demo)\n',
  );
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (!url) {
  process.stderr.write('db:seed: DATABASE_URL is not set (see .env.example)\n');
  process.exit(1);
}

const sql = postgres(url, { max: 2, onnotice: () => {} });
try {
  const db = createDb(sql);
  const summary = await seedBase(db);
  if (!process.argv.includes('--no-history')) {
    const started = Date.now();
    const history = await seedHistory(db);
    const seconds = Math.floor((Date.now() - started) / 1000);
    process.stdout.write(
      history
        ? `db:seed: ${history.days} days of history: ${history.sales} sales, ${history.voids} voids, ${history.returns} returns, ${history.adjustments} adjustments, ${history.restocks} restocks (${seconds} s), ledger reconciled\n`
        : 'db:seed: history already present, left alone\n',
    );
  }
  process.stdout.write(
    [
      `db:seed: ${summary.users} users, ${summary.outlets} outlets, ${summary.products} products`,
      `db:seed: sign in as spv1, spv2 or ba01 to ba10 with password: ${summary.demoPassword}`,
      'db:seed: every demo account must change this password at first sign in',
      '',
    ].join('\n'),
  );
} finally {
  await sql.end({ timeout: 5 });
}
