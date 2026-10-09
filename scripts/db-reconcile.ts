// Checks the ledger invariant: for every outlet and product, qty_on_hand = SUM(qty_delta).
// Exits 1 on any drift. Read only.
//   pnpm db:reconcile
import postgres from 'postgres';
import { createDb } from '../src/server/db/client';
import { reconcile } from '../src/server/ledger/reconcile';

const url = process.env.DATABASE_URL ?? process.env.MIGRATOR_DATABASE_URL;
if (!url) {
  process.stderr.write('db:reconcile: DATABASE_URL is not set (see .env.example)\n');
  process.exit(1);
}

const sql = postgres(url, { max: 1, onnotice: () => {} });
let drifted = false;
try {
  const { positions, drift } = await reconcile(createDb(sql));
  if (drift.length === 0) {
    process.stdout.write(`db:reconcile: OK, ${positions} positions, zero drift\n`);
  } else {
    drifted = true;
    process.stderr.write(`db:reconcile: DRIFT in ${drift.length} of ${positions} positions\n`);
    for (const d of drift) {
      process.stderr.write(
        `  outlet ${d.outletId} product ${d.productId}: balance ${d.balance}, ledger ${d.ledgerSum}\n`,
      );
    }
  }
} finally {
  await sql.end({ timeout: 5 });
}
process.exit(drifted ? 1 : 0);
