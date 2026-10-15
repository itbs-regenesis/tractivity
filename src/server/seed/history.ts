import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { addDays, type BusinessDate, businessDateOf, startOfBusinessDate } from '@/domain/dates';
import { AppError } from '@/domain/errors';
import type { RequestContext } from '../audit/audit';
import type { SessionUser } from '../auth/sessions';
import type { Db } from '../db/client';
import { outlets, products, salesOrderLines, salesOrders, users } from '../db/schema';
import { reconcile } from '../ledger/reconcile';
import { directStockEntry } from '../services/direct-entry';
import { selectOutlet } from '../services/outlet-session';
import { simulate } from '../services/promotion-admin';
import { approveRequest, createRequest, receiveRestock, rejectRequest } from '../services/requests';
import { createSale, voidSale } from '../services/sales';
import { initializeOutlet } from '../services/stock';

export type HistorySummary = {
  days: number;
  sales: number;
  voids: number;
  returns: number;
  adjustments: number;
  restocks: number;
  skipped: number;
};

/** A small seeded generator (mulberry32): the same seed always gives the same history. */
function generator(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    chance: (p: number) => next() < p,
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T,
  };
}

const HOURS = [10, 11, 12, 12, 13, 13, 14, 15, 16, 17, 18, 18, 19, 19, 20, 21];
const HOUR_MS = 3_600_000;

const asUser = (row: {
  id: string;
  username: string;
  fullName: string;
  role: string;
}): SessionUser => ({
  id: row.id,
  username: row.username,
  fullName: row.fullName,
  role: row.role as SessionUser['role'],
  mustChangePassword: false,
});

/**
 * Sixty days of sales, voids, returns, adjustments and restocks, made through the same services
 * the app uses with a simulated clock, so the ledger is consistent by construction. The last
 * two outlets are left uncounted to show the opening wizard, and a few requests stay pending.
 * Deterministic for a given seed. Does nothing when the demo BAs already have sales.
 */
export async function seedHistory(
  db: Db,
  options: { now?: Date; days?: number; seed?: number } = {},
): Promise<HistorySummary | null> {
  const now = options.now ?? new Date();
  const days = options.days ?? 60;
  const rng = generator(options.seed ?? 20_260_101);
  const summary: HistorySummary = {
    days,
    sales: 0,
    voids: 0,
    returns: 0,
    adjustments: 0,
    restocks: 0,
    skipped: 0,
  };

  const [spvRow] = await db.select().from(users).where(eq(users.username, 'spv1'));
  if (!spvRow) throw new Error('seedHistory needs the base seed first (spv1 is missing)');
  const spv = asUser(spvRow);
  const baRows = await db
    .select()
    .from(users)
    .where(and(eq(users.role, 'sales'), eq(users.isActive, true)))
    .orderBy(asc(users.username));
  const bas = baRows.filter((u) => /^ba\d{2}$/.test(u.username)).map(asUser);
  if (bas.length === 0) return null;

  const [done] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(salesOrders)
    .where(
      inArray(
        salesOrders.createdBy,
        bas.map((b) => b.id),
      ),
    );
  if ((done?.n ?? 0) > 0) return null;

  const outletRows = await db
    .select()
    .from(outlets)
    .where(eq(outlets.isActive, true))
    .orderBy(asc(outlets.code));
  const demoOutlets = outletRows.filter((o) => o.code.startsWith('GRD-'));
  const counted = demoOutlets.slice(0, Math.max(1, demoOutlets.length - 2));
  const catalog = await db
    .select()
    .from(products)
    .where(eq(products.isActive, true))
    .orderBy(asc(products.sortOrder));
  if (counted.length === 0 || catalog.length === 0) return null;

  const ctx = (actor: SessionUser): RequestContext => ({
    requestId: 'seed-history',
    ip: null,
    actorUserId: actor.id,
  });
  const today = businessDateOf(now);
  const firstDay = addDays(today, -(days - 1));

  // opening counts on the first morning, 6 of everything
  const openingAt = new Date(startOfBusinessDate(firstDay).getTime() + 6 * HOUR_MS);
  for (const outlet of counted) {
    await initializeOutlet(
      db,
      ctx(spv),
      spv.id,
      outlet.id,
      catalog.map((p) => ({ productId: p.id, countedQty: 6 })),
      openingAt,
    );
  }

  const attempt = async (fn: () => Promise<unknown>): Promise<boolean> => {
    try {
      await fn();
      return true;
    } catch (error) {
      if (error instanceof AppError) {
        summary.skipped += 1;
        return false;
      }
      throw error;
    }
  };

  for (let d = 0; d < days; d += 1) {
    const date: BusinessDate = addDays(firstDay, d);
    const dayStart = startOfBusinessDate(date).getTime();
    const weekend = [6, 7].includes(((new Date(dayStart + 7 * HOUR_MS).getUTCDay() + 6) % 7) + 1);
    const isToday = date === today;
    const limit = isToday ? now.getTime() : Number.POSITIVE_INFINITY;
    const at = (hour: number, minute: number) =>
      new Date(dayStart + hour * HOUR_MS + minute * 60_000);

    // morning restock: anything that is nearly out gets a delivery from the central warehouse
    const morning = at(7, 0);
    if (morning.getTime() <= limit) {
      for (const outlet of counted) {
        const low = await db.execute<{ product_id: string }>(sql`
          select product_id::text from stock_balances
          where outlet_id = ${outlet.id}::uuid and qty_on_hand < 4`);
        if (low.length === 0) continue;
        await attempt(() =>
          directStockEntry(
            db,
            ctx(spv),
            spv.id,
            {
              kind: 'restock',
              outletId: outlet.id,
              reason: 'Kiriman gudang pusat',
              items: low.map((r) => ({ productId: String(r.product_id), qty: 12 })),
            },
            morning,
          ),
        );
        summary.restocks += 1;
      }
    }

    const outletOf = new Map<string, (typeof counted)[number]>();
    for (const [index, ba] of bas.entries()) {
      // a BA works at a different outlet some days; one day in seven is off
      if (rng.chance(1 / 7)) continue;
      const outlet =
        counted[(index + d + (index % 3 === 0 ? Math.floor(d / 5) : 0)) % counted.length];
      if (!outlet) continue;
      const arrive = at(8, rng.int(0, 45));
      if (arrive.getTime() > limit) continue;
      if (!(await attempt(() => selectOutlet(db, ctx(ba), ba.id, outlet.id, arrive)))) continue;
      outletOf.set(ba.id, outlet);

      const sales = weekend ? rng.int(3, 7) : rng.int(2, 5);
      for (let s = 0; s < sales; s += 1) {
        const when = at(rng.pick(HOURS), rng.int(0, 59));
        if (when.getTime() > limit) continue;
        const lineCount = rng.int(1, 3);
        const picked = new Map<string, number>();
        for (let l = 0; l < lineCount; l += 1) {
          // popular SKUs sell more: squaring the draw leans toward the front of the catalog
          const product = catalog[Math.floor(rng.next() ** 2 * catalog.length)];
          if (product) picked.set(product.id, rng.int(1, 3));
        }
        const lines = [...picked].map(([productId, qty]) => ({ productId, qty }));

        let saleId: string | null = null;
        const ok = await attempt(async () => {
          const priced = await simulate(db, { outletId: outlet.id, at: when.toISOString(), lines });
          const result = await createSale(
            db,
            ctx(ba),
            ba,
            {
              clientUuid: crypto.randomUUID(),
              outletId: outlet.id,
              lines,
              clientGrandTotal: priced.grandTotal,
            },
            when,
          );
          saleId = result.sale.id;
        });
        if (!ok || !saleId) continue;
        summary.sales += 1;

        if (rng.chance(0.03)) {
          const voided = await attempt(() =>
            voidSale(
              db,
              ctx(ba),
              ba,
              saleId as string,
              'Salah input produk',
              new Date(when.getTime() + 8 * 60_000),
            ),
          );
          if (voided) summary.voids += 1;
          continue;
        }
        if (rng.chance(0.03)) {
          const askedAt = new Date(when.getTime() + 20 * 60_000);
          const decidedAt = new Date(when.getTime() + 3 * HOUR_MS);
          if (askedAt.getTime() > limit || decidedAt.getTime() > limit) continue;
          await attempt(async () => {
            const [line] = await db
              .select()
              .from(salesOrderLines)
              .where(
                and(
                  eq(salesOrderLines.orderId, saleId as string),
                  eq(salesOrderLines.isGift, false),
                ),
              )
              .limit(1);
            if (!line) return;
            const request = await createRequest(
              db,
              ctx(ba),
              ba,
              {
                type: 'return',
                orderId: saleId as string,
                items: [
                  {
                    orderLineId: line.id,
                    qty: 1,
                    condition: rng.chance(0.8) ? 'resalable' : 'damaged',
                  },
                ],
              },
              askedAt,
            );
            if (rng.chance(0.15)) {
              await rejectRequest(db, ctx(spv), spv, request.id, 'Nota tidak sesuai', decidedAt);
            } else {
              await approveRequest(db, ctx(spv), spv, request.id, {}, decidedAt);
              summary.returns += 1;
            }
          });
        }
      }
    }

    // a stock count that differs, and a restock the BA asked for
    for (const [baId, outlet] of outletOf) {
      const ba = bas.find((b) => b.id === baId);
      if (!ba) continue;
      const afternoon = at(15, rng.int(0, 50));
      if (afternoon.getTime() + 2 * HOUR_MS > limit) continue;
      if (rng.chance(0.04)) {
        await attempt(async () => {
          const product = rng.pick(catalog);
          const [balance] = await db.execute<{ q: number }>(sql`
            select qty_on_hand as q from stock_balances
            where outlet_id = ${outlet.id}::uuid and product_id = ${product.id}::uuid`);
          const counted = Math.max(0, Number(balance?.q ?? 0) - rng.int(1, 3));
          const request = await createRequest(
            db,
            ctx(ba),
            ba,
            {
              type: 'adjustment',
              items: [
                {
                  productId: product.id,
                  countedQty: counted,
                  reason: rng.pick(['rusak', 'hilang', 'salah hitung'] as const),
                },
              ],
              note: 'Hasil hitung fisik',
            },
            afternoon,
          );
          await approveRequest(
            db,
            ctx(spv),
            spv,
            request.id,
            {},
            new Date(afternoon.getTime() + HOUR_MS),
          );
          summary.adjustments += 1;
        });
      } else if (rng.chance(0.05)) {
        await attempt(async () => {
          const product = rng.pick(catalog);
          const asked = rng.int(6, 12);
          const request = await createRequest(
            db,
            ctx(ba),
            ba,
            {
              type: 'restock',
              items: [{ productId: product.id, qty: asked }],
              note: 'Stok menipis',
            },
            afternoon,
          );
          const approvedAt = new Date(afternoon.getTime() + HOUR_MS);
          const approved = await approveRequest(db, ctx(spv), spv, request.id, {}, approvedAt);
          await receiveRestock(
            db,
            ctx(ba),
            ba,
            request.id,
            {
              items: approved.items.map((item) => ({
                itemId: item.id,
                receivedQty: Math.max(0, (item.approvedQty ?? 0) - (rng.chance(0.2) ? 1 : 0)),
              })),
            },
            new Date(afternoon.getTime() + 2 * HOUR_MS),
          );
          summary.restocks += 1;
        });
      }
    }
  }

  // requests that wait for a decision, one of each kind, so the inbox is not empty
  const [lastOrder] = await db
    .select({ id: salesOrders.id, createdBy: salesOrders.createdBy })
    .from(salesOrders)
    .where(eq(salesOrders.status, 'completed'))
    .orderBy(sql`created_at desc`)
    .limit(1);
  const owner = bas.find((b) => b.id === lastOrder?.createdBy) ?? bas[0];
  const product = catalog[0];
  if (owner && product && lastOrder) {
    const pendingAt = new Date(now.getTime() - 20 * 60_000);
    const [line] = await db
      .select()
      .from(salesOrderLines)
      .where(and(eq(salesOrderLines.orderId, lastOrder.id), eq(salesOrderLines.isGift, false)))
      .limit(1);
    await attempt(() =>
      createRequest(
        db,
        ctx(owner),
        owner,
        { type: 'void', orderId: lastOrder.id, reason: 'Pembeli batal setelah bayar' },
        pendingAt,
      ),
    );
    if (line) {
      await attempt(() =>
        createRequest(
          db,
          ctx(owner),
          owner,
          {
            type: 'return',
            orderId: lastOrder.id,
            items: [{ orderLineId: line.id, qty: 1, condition: 'resalable' }],
          },
          pendingAt,
        ),
      );
    }
    // restock and adjustment need the BA to be at an outlet right now
    const outlet = counted[0];
    if (outlet) {
      await attempt(() => selectOutlet(db, ctx(owner), owner.id, outlet.id, pendingAt));
      await attempt(() =>
        createRequest(
          db,
          ctx(owner),
          owner,
          { type: 'restock', items: [{ productId: product.id, qty: 10 }], note: 'Stok menipis' },
          pendingAt,
        ),
      );
      await attempt(() =>
        createRequest(
          db,
          ctx(owner),
          owner,
          {
            type: 'adjustment',
            items: [{ productId: product.id, countedQty: 2, reason: 'rusak' }],
            note: 'Dua botol pecah',
          },
          pendingAt,
        ),
      );
    }
  }

  const check = await reconcile(db);
  if (check.drift.length > 0) {
    throw new Error(`seed history left ${check.drift.length} positions out of balance`);
  }
  return summary;
}
