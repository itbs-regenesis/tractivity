import { and, asc, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { isAppError } from '../../src/domain/errors';
import type { MovementInput, MovementType } from '../../src/domain/ledger';
import { errorMessage } from '../../src/lib/i18n/errors';
import { newId } from '../../src/server/db/ids';
import { stockBalances, stockMovements } from '../../src/server/db/schema';
import { recordMovement, recordMovements } from '../../src/server/ledger/ledger-service';
import { reconcile } from '../../src/server/ledger/reconcile';
import { createOutlet, createProduct, createUser, openConnections } from './helpers';

const { appDb: db, migratorSql: owner } = openConnections();

let userId: string;
beforeAll(async () => {
  userId = await createUser(db);
});

function move(
  outletId: string,
  productId: string,
  type: MovementType,
  qtyDelta: number,
  extra: Partial<MovementInput> = {},
): MovementInput {
  return {
    outletId,
    productId,
    type,
    qtyDelta,
    refType: 'direct_entry',
    createdBy: userId,
    ...extra,
  };
}

async function position() {
  return { outletId: (await createOutlet(db)).id, productId: await createProduct(db) };
}

async function balanceOf(outletId: string, productId: string): Promise<number | undefined> {
  const [row] = await db
    .select({ qty: stockBalances.qtyOnHand })
    .from(stockBalances)
    .where(and(eq(stockBalances.outletId, outletId), eq(stockBalances.productId, productId)));
  return row?.qty;
}

async function movementCount(outletId: string, productId: string): Promise<number> {
  const rows = await db
    .select({ id: stockMovements.id })
    .from(stockMovements)
    .where(and(eq(stockMovements.outletId, outletId), eq(stockMovements.productId, productId)));
  return rows.length;
}

describe('recording movements', () => {
  it('follows a full life of stock and reports the balance after each step', async () => {
    const { outletId, productId } = await position();
    const steps: Array<[MovementType, number, number]> = [
      ['opening', 6, 6],
      ['sale', -2, 4],
      ['void_sale', 2, 6],
      ['return_in', 1, 7],
      ['gift_out', -1, 6],
      ['restock_in', 10, 16],
      ['adjustment', -3, 13],
    ];
    for (const [type, delta, expected] of steps) {
      const reason = type === 'adjustment' ? 'rusak' : null;
      const recorded = await db.transaction((tx) =>
        recordMovement(tx, move(outletId, productId, type, delta, { reason })),
      );
      expect(recorded.balanceAfter, type).toBe(expected);
    }
    expect(await balanceOf(outletId, productId)).toBe(13);

    const ledger = await db
      .select({ type: stockMovements.type, delta: stockMovements.qtyDelta })
      .from(stockMovements)
      .where(and(eq(stockMovements.outletId, outletId), eq(stockMovements.productId, productId)))
      .orderBy(asc(stockMovements.id)); // UUIDv7 sorts by creation time
    expect(ledger.map((l) => l.type)).toEqual(steps.map(([type]) => type));
    expect(ledger.reduce((sum, l) => sum + l.delta, 0)).toBe(13);
    expect((await reconcile(db, { outletIds: [outletId] })).drift).toEqual([]);
  });

  it('creates the balance row on the first movement', async () => {
    const { outletId, productId } = await position();
    expect(await balanceOf(outletId, productId)).toBeUndefined();
    await db.transaction((tx) => recordMovement(tx, move(outletId, productId, 'opening', 6)));
    expect(await balanceOf(outletId, productId)).toBe(6);
  });

  it('stores the reference, reason and author on the movement', async () => {
    const { outletId, productId } = await position();
    const orderRef = newId();
    const recorded = await db.transaction((tx) =>
      recordMovement(
        tx,
        move(outletId, productId, 'restock_in', 4, {
          refType: 'stock_request',
          refId: orderRef,
          reason: 'Kiriman gudang',
        }),
      ),
    );
    const [row] = await db.select().from(stockMovements).where(eq(stockMovements.id, recorded.id));
    expect(row).toMatchObject({
      outletId,
      productId,
      type: 'restock_in',
      qtyDelta: 4,
      refType: 'stock_request',
      refId: orderRef,
      reason: 'Kiriman gudang',
      createdBy: userId,
    });
  });

  it('applies repeated positions in the caller order within one call', async () => {
    const { outletId, productId } = await position();
    await db.transaction((tx) => recordMovement(tx, move(outletId, productId, 'opening', 3)));

    // -2 then -2 would leave -1: the second one fails and nothing is written
    const failing = db.transaction((tx) =>
      recordMovements(tx, [
        move(outletId, productId, 'sale', -2),
        move(outletId, productId, 'sale', -2),
      ]),
    );
    await expect(failing).rejects.toMatchObject({ code: 'STOCK_INSUFFICIENT' });
    expect(await balanceOf(outletId, productId)).toBe(3);

    // -2, +1, -2 stays non negative at every step and ends at 0
    const ok = await db.transaction((tx) =>
      recordMovements(tx, [
        move(outletId, productId, 'sale', -2),
        move(outletId, productId, 'void_sale', 1),
        move(outletId, productId, 'sale', -2),
      ]),
    );
    expect(ok.map((m) => m.balanceAfter)).toEqual([1, 2, 0]);
    expect(await balanceOf(outletId, productId)).toBe(0);
  });
});

describe('refusing to oversell', () => {
  it('throws STOCK_INSUFFICIENT with what is left, in Indonesian', async () => {
    const { outletId, productId } = await position();
    await db.transaction((tx) => recordMovement(tx, move(outletId, productId, 'opening', 2)));

    const error = await db
      .transaction((tx) => recordMovement(tx, move(outletId, productId, 'sale', -3)))
      .catch((e: unknown) => e);
    expect(isAppError(error, 'STOCK_INSUFFICIENT')).toBe(true);
    const { details } = error as { details: Record<string, number> };
    expect(details).toEqual({ available: 2, requested: 3 });
    expect(errorMessage('STOCK_INSUFFICIENT', details)).toBe('Stok tidak cukup: tersisa 2');
    expect(await balanceOf(outletId, productId)).toBe(2);
  });

  it('refuses to sell a SKU that was never stocked', async () => {
    const { outletId, productId } = await position();
    await expect(
      db.transaction((tx) => recordMovement(tx, move(outletId, productId, 'sale', -1))),
    ).rejects.toMatchObject({
      code: 'STOCK_INSUFFICIENT',
      details: { available: 0, requested: 1 },
    });
    expect(await movementCount(outletId, productId)).toBe(0);
  });

  it('is all or nothing: one short line cancels its siblings', async () => {
    const outletId = (await createOutlet(db)).id;
    const [a, b] = [await createProduct(db), await createProduct(db)];
    await db.transaction((tx) =>
      recordMovements(tx, [move(outletId, a, 'opening', 5), move(outletId, b, 'opening', 1)]),
    );

    await expect(
      db.transaction((tx) =>
        recordMovements(tx, [move(outletId, a, 'sale', -1), move(outletId, b, 'sale', -4)]),
      ),
    ).rejects.toMatchObject({ code: 'STOCK_INSUFFICIENT' });

    expect(await balanceOf(outletId, a)).toBe(5);
    expect(await balanceOf(outletId, b)).toBe(1);
    expect(await movementCount(outletId, a)).toBe(1);
    expect((await reconcile(db, { outletIds: [outletId] })).drift).toEqual([]);
  });

  it('rolls everything back when the caller aborts after recording', async () => {
    const { outletId, productId } = await position();
    await db.transaction((tx) => recordMovement(tx, move(outletId, productId, 'opening', 6)));

    await expect(
      db.transaction(async (tx) => {
        await recordMovement(tx, move(outletId, productId, 'sale', -4));
        throw new Error('the sale failed later, for another reason');
      }),
    ).rejects.toThrow('another reason');

    expect(await balanceOf(outletId, productId)).toBe(6);
    expect(await movementCount(outletId, productId)).toBe(1);
  });

  it('rejects invalid movements before touching the database', async () => {
    const { outletId, productId } = await position();
    for (const bad of [
      move(outletId, productId, 'sale', 0),
      move(outletId, productId, 'sale', 2),
      move(outletId, productId, 'restock_in', -2),
      move(outletId, productId, 'adjustment', -1), // no reason
      move(outletId, productId, 'opening', 1.5),
    ]) {
      await expect(db.transaction((tx) => recordMovement(tx, bad))).rejects.toMatchObject({
        code: 'INVALID_MOVEMENT',
      });
    }
    expect(await movementCount(outletId, productId)).toBe(0);
    expect(await balanceOf(outletId, productId)).toBeUndefined();
  });
});

describe('reconcile detects every kind of drift', () => {
  async function stocked(qty: number) {
    const p = await position();
    await db.transaction((tx) => recordMovement(tx, move(p.outletId, p.productId, 'opening', qty)));
    return p;
  }

  it('reports zero drift for an untouched history and counts the positions', async () => {
    const { outletId } = await stocked(6);
    const result = await reconcile(db, { outletIds: [outletId] });
    expect(result).toEqual({ positions: 1, drift: [] });
  });

  it('finds a balance that was edited behind the ledger', async () => {
    const { outletId, productId } = await stocked(6);
    await owner`update stock_balances set qty_on_hand = 9 where outlet_id = ${outletId} and product_id = ${productId}`;
    const { drift } = await reconcile(db, { outletIds: [outletId] });
    expect(drift).toEqual([{ outletId, productId, balance: 9, ledgerSum: 6 }]);
  });

  it('finds a movement that never reached the balance', async () => {
    const { outletId, productId } = await stocked(6);
    await owner`insert into stock_movements (id, outlet_id, product_id, type, qty_delta, ref_type, created_by)
      values (${newId()}, ${outletId}, ${productId}, 'restock_in', 5, 'direct_entry', ${userId})`;
    const { drift } = await reconcile(db, { outletIds: [outletId] });
    expect(drift).toEqual([{ outletId, productId, balance: 6, ledgerSum: 11 }]);
  });

  it('finds movements whose balance row was deleted, and a balance with no movements', async () => {
    const lost = await stocked(4);
    await owner`delete from stock_balances where outlet_id = ${lost.outletId} and product_id = ${lost.productId}`;
    expect((await reconcile(db, { outletIds: [lost.outletId] })).drift).toEqual([
      { outletId: lost.outletId, productId: lost.productId, balance: 0, ledgerSum: 4 },
    ]);

    const ghost = await position();
    await owner`insert into stock_balances (outlet_id, product_id, qty_on_hand) values (${ghost.outletId}, ${ghost.productId}, 3)`;
    expect((await reconcile(db, { outletIds: [ghost.outletId] })).drift).toEqual([
      { outletId: ghost.outletId, productId: ghost.productId, balance: 3, ledgerSum: 0 },
    ]);
  });

  it('only looks at the outlets it is asked about', async () => {
    const clean = await stocked(2);
    const dirty = await stocked(2);
    await owner`update stock_balances set qty_on_hand = 7 where outlet_id = ${dirty.outletId}`;
    expect((await reconcile(db, { outletIds: [clean.outletId] })).drift).toEqual([]);
    expect((await reconcile(db, { outletIds: [dirty.outletId] })).drift).toHaveLength(1);
    expect((await reconcile(db, { outletIds: [] })).positions).toBe(0);
  });
});
