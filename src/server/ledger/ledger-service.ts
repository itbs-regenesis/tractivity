import { and, eq, sql } from 'drizzle-orm';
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
  const onHand = new Map<string, number>();
  for (const position of positions) {
    await tx
      .insert(stockBalances)
      .values({ outletId: position.outletId, productId: position.productId, qtyOnHand: 0 })
      .onConflictDoNothing();
    const [row] = await tx
      .select({ qty: stockBalances.qtyOnHand })
      .from(stockBalances)
      .where(matches(position))
      .for('update');
    onHand.set(positionKey(position.outletId, position.productId), row?.qty ?? 0);
  }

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
    })),
  );

  for (const position of positions) {
    await tx
      .update(stockBalances)
      .set({
        qtyOnHand: onHand.get(positionKey(position.outletId, position.productId)) ?? 0,
        updatedAt: sql`now()`,
      })
      .where(matches(position));
  }

  return recorded;
}

export async function recordMovement(tx: Tx, input: MovementInput): Promise<RecordedMovement> {
  const [recorded] = await recordMovements(tx, [input]);
  if (!recorded) throw new Error('recordMovements returned nothing for one movement');
  return recorded;
}
