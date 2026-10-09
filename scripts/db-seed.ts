// Loads demo data through the application's services. Refuses to run in production.
//   pnpm db:seed
import postgres from 'postgres';
import { createDb } from '../src/server/db/client';
import { seedBase } from '../src/server/seed/base';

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
  const summary = await seedBase(createDb(sql));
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
