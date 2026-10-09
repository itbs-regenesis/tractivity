import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { isAppError } from '../../src/domain/errors';
import type { MovementInput, MovementType } from '../../src/domain/ledger';
import { stockBalances, stockMovements } from '../../src/server/db/schema';
import { recordMovement, recordMovements } from '../../src/server/ledger/ledger-service';
import { reconcile } from '../../src/server/ledger/reconcile';
import { createOutlet, createProduct, createUser, openConnections } from './helpers';

const { appDb: db, appSql, migratorSql } = openConnections();

let userId: string;
beforeAll(async () => {
  userId = await createUser(db);
});

const move = (
  outletId: string,
  productId: string,
  type: MovementType,
  qtyDelta: number,
  reason?: string,
): MovementInput => ({
  outletId,
  productId,
  type,
  qtyDelta,
  refType: 'direct_entry',
  createdBy: userId,
  reason: reason ?? null,
});

async function stockedPosition(qty: number) {
  const outletId = (await createOutlet(db)).id;
  const productId = await createProduct(db);
  if (qty > 0)
    await db.transaction((tx) => recordMovement(tx, move(outletId, productId, 'opening', qty)));
  return { outletId, productId };
}

async function onHand(outletId: string, productId: string): Promise<number> {
  const [row] = await db
    .select({ qty: stockBalances.qtyOnHand })
    .from(stockBalances)
    .where(and(eq(stockBalances.outletId, outletId), eq(stockBalances.productId, productId)));
  return row?.qty ?? 0;
}

describe('two BAs selling the last unit', () => {
  it('exactly one succeeds and the other gets the stock error (repeated)', async () => {
    for (let round = 0; round < 8; round++) {
      const { outletId, productId } = await stockedPosition(1);
      const [first, second] = await Promise.allSettled([
        db.transaction((tx) => recordMovement(tx, move(outletId, productId, 'sale', -1))),
        db.transaction((tx) => recordMovement(tx, move(outletId, productId, 'sale', -1))),
      ]);

      const outcomes = [first, second].map((r) => r.status);
      expect(
        outcomes.filter((s) => s === 'fulfilled'),
        `round ${round}`,
      ).toHaveLength(1);
      const failed = [first, second].find((r) => r.status === 'rejected');
      expect(
        failed && isAppError((failed as PromiseRejectedResult).reason, 'STOCK_INSUFFICIENT'),
      ).toBe(true);

      expect(await onHand(outletId, productId)).toBe(0);
      const sales = await db
        .select({ id: stockMovements.id })
        .from(stockMovements)
        .where(and(eq(stockMovements.productId, productId), eq(stockMovements.type, 'sale')));
      expect(sales).toHaveLength(1);
    }
  });

  it('with 5 units and 20 racers, exactly 5 sell and nothing goes negative', async () => {
    const { outletId, productId } = await stockedPosition(5);
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () =>
        db.transaction((tx) => recordMovement(tx, move(outletId, productId, 'sale', -1))),
      ),
    );
    const sold = results.filter((r) => r.status === 'fulfilled');
    const refused = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(sold).toHaveLength(5);
    expect(refused).toHaveLength(15);
    expect(refused.every((r) => isAppError(r.reason, 'STOCK_INSUFFICIENT'))).toBe(true);
    expect(await onHand(outletId, productId)).toBe(0);
    expect((await reconcile(db, { outletIds: [outletId] })).drift).toEqual([]);
  });
});

describe('transactions touching the same SKUs in opposite order', () => {
  it('never deadlock, because locks are taken in one sorted order', async () => {
    const outletId = (await createOutlet(db)).id;
    const [a, b, c] = [await createProduct(db), await createProduct(db), await createProduct(db)];
    await db.transaction((tx) =>
      recordMovements(
        tx,
        [a, b, c].map((p) => move(outletId, p, 'opening', 100)),
      ),
    );

    const forward = [a, b, c];
    const backward = [c, b, a];
    const results = await Promise.allSettled(
      Array.from({ length: 36 }, (_, i) =>
        db.transaction((tx) =>
          recordMovements(
            tx,
            (i % 2 === 0 ? forward : backward).map((p) => move(outletId, p, 'sale', -1)),
          ),
        ),
      ),
    );

    const failures = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(failures.map((f) => String(f.reason))).toEqual([]);
    for (const product of [a, b, c]) expect(await onHand(outletId, product)).toBe(100 - 36);
    expect((await reconcile(db, { outletIds: [outletId] })).drift).toEqual([]);
  });

  it('control: the same pattern WITHOUT ordered locking does deadlock (so the test above has teeth)', async () => {
    const outletId = (await createOutlet(db)).id;
    const [a, b] = [await createProduct(db), await createProduct(db)];
    await db.transaction((tx) =>
      recordMovements(
        tx,
        [a, b].map((p) => move(outletId, p, 'opening', 10)),
      ),
    );

    const lock = async (first: string, second: string) =>
      appSql.begin(async (sql) => {
        await sql`select 1 from stock_balances where outlet_id = ${outletId} and product_id = ${first} for update`;
        await new Promise((resolve) => setTimeout(resolve, 150)); // let the other side take its first lock
        await sql`select 1 from stock_balances where outlet_id = ${outletId} and product_id = ${second} for update`;
      });

    const [x, y] = await Promise.allSettled([lock(a, b), lock(b, a)]);
    const codes = [x, y]
      .filter((r) => r.status === 'rejected')
      .map((r) => (r as PromiseRejectedResult).reason?.code);
    expect(codes).toContain('40P01'); // deadlock_detected: the database killed one of them
  });
});

describe('many different operations at once', () => {
  it('keeps balance = starting stock + the deltas that were accepted, never negative', async () => {
    const { outletId, productId } = await stockedPosition(10);
    const plan: Array<[MovementType, number]> = [];
    for (let i = 0; i < 60; i++) {
      const pick = i % 5;
      plan.push(
        pick === 0
          ? ['sale', -2]
          : pick === 1
            ? ['restock_in', 3]
            : pick === 2
              ? ['gift_out', -1]
              : pick === 3
                ? ['void_sale', 1]
                : ['sale', -3],
      );
    }
    const results = await Promise.allSettled(
      plan.map(([type, delta]) =>
        db.transaction((tx) => recordMovement(tx, move(outletId, productId, type, delta))),
      ),
    );

    let expected = 10;
    results.forEach((result, i) => {
      const delta = plan[i]?.[1] ?? 0;
      if (result.status === 'fulfilled') expected += delta;
      else expect(isAppError(result.reason, 'STOCK_INSUFFICIENT')).toBe(true);
    });
    expect(await onHand(outletId, productId)).toBe(expected);
    expect(expected).toBeGreaterThanOrEqual(0);
    expect((await reconcile(db, { outletIds: [outletId] })).drift).toEqual([]);
  });

  it('survives many first touches of a position that has no balance row yet', async () => {
    const outletId = (await createOutlet(db)).id;
    const productId = await createProduct(db);
    const results = await Promise.allSettled(
      Array.from({ length: 12 }, () =>
        db.transaction((tx) => recordMovement(tx, move(outletId, productId, 'restock_in', 2))),
      ),
    );
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(0);
    expect(await onHand(outletId, productId)).toBe(24);

    const rows =
      await migratorSql`select count(*)::int as n from stock_balances where outlet_id = ${outletId} and product_id = ${productId}`;
    expect(rows[0]?.n).toBe(1);
  });
});
