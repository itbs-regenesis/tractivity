import { and, asc, eq, or, sql } from 'drizzle-orm';
import {
  applyDelta,
  assertValidMovement,
  comparePositions,
  type MovementInput,
  positionKey,
} from '@/domain/ledger';
import type { Tx } from '../db/client';
import { newId } from '../db/ids';
import { stockBalances, stockMovements } from '../db/schema';

export type RecordedMovement = MovementInput & {
  id: string;
  /** On hand quantity right after this movement was applied. */
  balanceAfter: number;
};

type Position = { outletId: string; productId: string };

function distinctPositions(inputs: readonly MovementInput[]): Position[] {
  const seen = new Map<string, Position>();
  for (const { outletId, productId } of inputs) {
    seen.set(positionKey(outletId, productId), { outletId, productId });
  }
  return [...seen.values()].sort(comparePositions);
}

const matches = (p: Position) =>
  and(eq(stockBalances.outletId, p.outletId), eq(stockBalances.productId, p.productId));

/**
 * Creates missing balance rows and locks all the given rows with one statement each, returning
 * the quantities. `positions` must already be sorted (comparePositions): the missing rows are
 * inserted in that order, and SELECT ... ORDER BY ... FOR UPDATE locks in the same order (the
 * lock node sits above the sort), so concurrent transactions always take locks the same way.
 * Batching matters: a 31 SKU opening count used to need about a hundred round trips.
 */
async function lockPositions(tx: Tx, positions: readonly Position[]): Promise<Map<string, number>> {
  const onHand = new Map<string, number>();
  if (positions.length === 0) return onHand;
  await tx
    .insert(stockBalances)
    .values(positions.map((p) => ({ outletId: p.outletId, productId: p.productId, qtyOnHand: 0 })))
    .onConflictDoNothing();
  const rows = await tx
    .select({
      outletId: stockBalances.outletId,
      productId: stockBalances.productId,
      qty: stockBalances.qtyOnHand,
    })
    .from(stockBalances)
    .where(or(...positions.map(matches)))
    .orderBy(asc(stockBalances.outletId), asc(stockBalances.productId))
    .for('update');
  for (const row of rows) onHand.set(positionKey(row.outletId, row.productId), row.qty);
  return onHand;
}

/**
 * Appends movements to the ledger and updates the balance projection, atomically, inside the
 * caller's transaction (that is what the Tx parameter type enforces).
 *
 * How it stays correct (4.2):
 * 1. Every affected balance row is created if missing, then locked with SELECT ... FOR UPDATE.
 *    Rows are always taken in the same sorted (outlet, product) order, so two transactions that
 *    touch the same SKUs in opposite order cannot deadlock.
 * 2. The movements are applied in the caller's order against the locked quantities. The first
 *    one that would take stock below zero throws STOCK_INSUFFICIENT and nothing is written.
 * 3. Movements are inserted, and each balance is set to its final quantity.
 *
 * The CHECK constraint (qty_on_hand >= 0) and the append only trigger remain as safety nets.
 * Call this last in the transaction where possible: the row locks are held until commit.
 */
export async function recordMovements(
  tx: Tx,
  inputs: readonly MovementInput[],
): Promise<RecordedMovement[]> {
  for (const movement of inputs) assertValidMovement(movement);
  if (inputs.length === 0) return [];

  const positions = distinctPositions(inputs);
  const onHand = await lockPositions(tx, positions);

  const recorded: RecordedMovement[] = inputs.map((movement) => {
    const key = positionKey(movement.outletId, movement.productId);
    const next = applyDelta(onHand.get(key) ?? 0, movement.qtyDelta);
    onHand.set(key, next);
    return { ...movement, id: newId(), balanceAfter: next };
  });

  await tx.insert(stockMovements).values(
    recorded.map((movement) => ({
      id: movement.id,
      outletId: movement.outletId,
      productId: movement.productId,
      type: movement.type,
      qtyDelta: movement.qtyDelta,
      refType: movement.refType,
      refId: movement.refId ?? null,
      reason: movement.reason ?? null,
      createdBy: movement.createdBy,
      ...(movement.at && { createdAt: movement.at }),
    })),
  );

  const finalRows = positions.map(
    (p) =>
      sql`(${p.outletId}::uuid, ${p.productId}::uuid, ${onHand.get(positionKey(p.outletId, p.productId)) ?? 0}::integer)`,
  );
  await tx.execute(sql`
    update stock_balances as b
    set qty_on_hand = v.qty, updated_at = now()
    from (values ${sql.join(finalRows, sql`, `)}) as v(outlet_id, product_id, qty)
    where b.outlet_id = v.outlet_id and b.product_id = v.product_id
  `);

  return recorded;
}

export async function recordMovement(tx: Tx, input: MovementInput): Promise<RecordedMovement> {
  const [recorded] = await recordMovements(tx, [input]);
  if (!recorded) throw new Error('recordMovements returned nothing for one movement');
  return recorded;
}

/**
 * Locks the given balance rows (in the global sorted order, creating missing ones at 0) and
 * returns the quantities. Used when a decision depends on stock, such as whether a gift can be
 * given, so the decision and the movements that follow see the same numbers.
 */
export async function lockBalances(
  tx: Tx,
  wanted: readonly Position[],
): Promise<Map<string, number>> {
  const unique = new Map<string, Position>();
  for (const { outletId, productId } of wanted) {
    unique.set(positionKey(outletId, productId), { outletId, productId });
  }
  return lockPositions(tx, [...unique.values()].sort(comparePositions));
}
