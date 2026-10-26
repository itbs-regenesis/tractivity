// Loads the base data every installation needs: the 31 SKUs of data/uriage_products_seed.csv.
// Idempotent. Demo users and history are separate (pnpm seed:dummy).
//   pnpm db:seed
import postgres from 'postgres';
import { createDb } from '../src/server/db/client';
import { seedProducts } from '../src/server/seed/base';

const url = process.env.DATABASE_URL;
if (!url) {
  process.stderr.write('db:seed: DATABASE_URL is not set (see .env.example)\n');
  process.exit(1);
}

const sql = postgres(url, { max: 2, onnotice: () => {} });
try {
  const result = await seedProducts(createDb(sql));
  if (result.issues.length > 0) {
    for (const issue of result.issues) {
      process.stderr.write(`db:seed: line ${issue.line} ${issue.field} ${issue.code}\n`);
    }
    process.exit(1);
  }
  process.stdout.write(`db:seed: products created ${result.created}, updated ${result.updated}\n`);
} finally {
  await sql.end({ timeout: 5 });
}
