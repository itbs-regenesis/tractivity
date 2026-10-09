import { sql } from 'drizzle-orm';
import type { Db, Tx } from '../db/client';

export type Drift = {
  outletId: string;
  productId: string;
  /** stock_balances.qty_on_hand (0 when there is no balance row). */
  balance: number;
  /** SUM(stock_movements.qty_delta) (0 when there are no movements). */
  ledgerSum: number;
};

export type ReconcileResult = {
  /** Number of outlet and product positions compared. */
  positions: number;
  drift: Drift[];
};

type Row = { outlet_id: string; product_id: string; balance: number; ledger_sum: string };

/**
 * Compares every balance with the sum of its ledger movements (the invariant of 4.2). Returns
 * every position where they differ, including a balance with no movements and movements with no
 * balance row. Optionally limited to some outlets (used by tests that share a database).
 */
export async function reconcile(
  db: Db | Tx,
  options: { outletIds?: readonly string[] } = {},
): Promise<ReconcileResult> {
  const scope =
    options.outletIds === undefined
      ? sql``
      : options.outletIds.length === 0
        ? sql`where false`
        : sql`where outlet_id in (${sql.join(
            options.outletIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          )})`;

  const rows = (await db.execute(sql`
    with ledger as (
      select outlet_id, product_id, sum(qty_delta)::bigint as ledger_sum
      from stock_movements
      ${scope}
      group by outlet_id, product_id
    ),
    balances as (
      select outlet_id, product_id, qty_on_hand
      from stock_balances
      ${scope}
    )
    select
      coalesce(b.outlet_id, l.outlet_id) as outlet_id,
      coalesce(b.product_id, l.product_id) as product_id,
      coalesce(b.qty_on_hand, 0) as balance,
      coalesce(l.ledger_sum, 0)::text as ledger_sum
    from balances b
    full outer join ledger l using (outlet_id, product_id)
    order by 1, 2
  `)) as unknown as Row[];

  const drift = rows
    .filter((row) => BigInt(row.balance) !== BigInt(row.ledger_sum))
    .map((row) => ({
      outletId: row.outlet_id,
      productId: row.product_id,
      balance: Number(row.balance),
      ledgerSum: Number(row.ledger_sum),
    }));

  return { positions: rows.length, drift };
}
