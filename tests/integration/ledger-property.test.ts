import { and, eq } from 'drizzle-orm';
import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import { isAppError } from '../../src/domain/errors';
import {
  MOVEMENT_DIRECTION,
  MOVEMENT_TYPES,
  type MovementInput,
  type MovementType,
} from '../../src/domain/ledger';
import { stockBalances, stockMovements } from '../../src/server/db/schema';
import { recordMovements } from '../../src/server/ledger/ledger-service';
import { reconcile } from '../../src/server/ledger/reconcile';
import { createOutlet, createProduct, createUser, openConnections } from './helpers';

const { appDb: db } = openConnections();

let userId: string;
beforeAll(async () => {
  userId = await createUser(db);
});

const OUTLETS = 2;
const PRODUCTS = 3;

type Item = { outlet: number; product: number; type: MovementType; qty: number; negative: boolean };
type Op = Item[]; // one transaction: a single movement or a batch of several

const itemArb: fc.Arbitrary<Item> = fc.record({
  outlet: fc.integer({ min: 0, max: OUTLETS - 1 }),
  product: fc.integer({ min: 0, max: PRODUCTS - 1 }),
  type: fc.constantFrom(...MOVEMENT_TYPES),
  qty: fc.integer({ min: 1, max: 6 }),
  negative: fc.boolean(), // only used by adjustments; other types have a fixed direction
});

const opArb: fc.Arbitrary<Op> = fc.oneof(
  { weight: 3, arbitrary: itemArb.map((item) => [item]) },
  { weight: 1, arbitrary: fc.array(itemArb, { minLength: 2, maxLength: 4 }) },
);

function signedDelta(item: Item): number {
  const direction = MOVEMENT_DIRECTION[item.type];
  const negative = direction === 'out' || (direction === 'either' && item.negative);
  return negative ? -item.qty : item.qty;
}

describe('ledger invariants under random operation sequences', () => {
  it('the database always agrees with an in-memory model and never drifts (property)', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(opArb, { minLength: 4, maxLength: 30 }), async (ops) => {
        // Fresh outlets and products per run, so runs cannot see each other.
        const outletIds = await Promise.all(
          Array.from({ length: OUTLETS }, async () => (await createOutlet(db)).id),
        );
        const productIds = await Promise.all(
          Array.from({ length: PRODUCTS }, () => createProduct(db)),
        );
        const key = (o: number, p: number) => `${o}:${p}`;
        const model = new Map<string, number>();
        let acceptedMovements = 0;

        for (const op of ops) {
          const inputs: MovementInput[] = op.map((item) => ({
            outletId: outletIds[item.outlet] as string,
            productId: productIds[item.product] as string,
            type: item.type,
            qtyDelta: signedDelta(item),
            refType: 'direct_entry',
            reason: item.type === 'adjustment' ? 'salah hitung' : null,
            createdBy: userId,
          }));

          // The model: apply in order on a copy; the whole operation is refused if any step goes below zero.
          const copy = new Map(model);
          let refused = false;
          for (const item of op) {
            const k = key(item.outlet, item.product);
            const next = (copy.get(k) ?? 0) + signedDelta(item);
            if (next < 0) {
              refused = true;
              break;
            }
            copy.set(k, next);
          }

          const outcome = await db
            .transaction((tx) => recordMovements(tx, inputs))
            .then(
              (recorded) => ({ ok: true as const, recorded }),
              (error: unknown) => ({ ok: false as const, error }),
            );

          if (refused) {
            expect(outcome.ok).toBe(false);
            if (!outcome.ok) expect(isAppError(outcome.error, 'STOCK_INSUFFICIENT')).toBe(true);
          } else {
            expect(outcome.ok).toBe(true);
            if (outcome.ok) {
              // balanceAfter must follow the model step by step
              const running = new Map(model);
              outcome.recorded.forEach((movement, i) => {
                const item = op[i] as Item;
                const k = key(item.outlet, item.product);
                running.set(k, (running.get(k) ?? 0) + signedDelta(item));
                expect(movement.balanceAfter).toBe(running.get(k));
              });
            }
            for (const [k, v] of copy) model.set(k, v);
            acceptedMovements += op.length;
          }
        }

        // 1. every balance equals the model, and none is negative
        for (let o = 0; o < OUTLETS; o++) {
          for (let p = 0; p < PRODUCTS; p++) {
            const [row] = await db
              .select({ qty: stockBalances.qtyOnHand })
              .from(stockBalances)
              .where(
                and(
                  eq(stockBalances.outletId, outletIds[o] as string),
                  eq(stockBalances.productId, productIds[p] as string),
                ),
              );
            const actual = row?.qty ?? 0;
            expect(actual).toBe(model.get(key(o, p)) ?? 0);
            expect(actual).toBeGreaterThanOrEqual(0);
          }
        }

        // 2. only accepted movements reached the ledger
        let ledgerRows = 0;
        for (const outletId of outletIds) {
          ledgerRows += (
            await db
              .select({ id: stockMovements.id })
              .from(stockMovements)
              .where(eq(stockMovements.outletId, outletId))
          ).length;
        }
        expect(ledgerRows).toBe(acceptedMovements);

        // 3. the invariant itself: qty_on_hand = SUM(qty_delta) everywhere
        expect((await reconcile(db, { outletIds })).drift).toEqual([]);
      }),
      { numRuns: 40 },
    );
  }, 120_000);
});
