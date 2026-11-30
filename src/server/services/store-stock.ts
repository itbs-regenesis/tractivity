import { and, asc, desc, eq, gte, ilike, inArray, isNull, or, sql } from 'drizzle-orm';
import { addDays, businessDateOf } from '@/domain/dates';
import { AppError } from '@/domain/errors';
import { movementEffect } from '@/domain/stock-movement';
import type {
  ProductStockDto,
  StockLineDto,
  StoreStockDetailDto,
  StoreStockDto,
  StoreStockListDto,
} from '@/lib/api-schemas-store';
import type { Db } from '../db/client';
import {
  outlets,
  products,
  regions,
  saleItems,
  sales,
  shifts,
  stockCounts,
  stockMovements,
  stockVisitItems,
  stockVisits,
} from '../db/schema';
import { classifyStores } from './classification';
import { likePattern } from './search';
import { getSettings } from './settings';

/*
 * The stock of every store "right now" (D126). It is an ESTIMATE built from what people counted:
 * the newest count of each product at each store (the DA's opening or closing count of a work day,
 * or the SPV's count on a visit) minus the units sold at that store since the count, plus the
 * deliveries and transfers recorded since the count (D139). Stock that moves without a record is not
 * seen, so the next count corrects the figure. Nothing is typed in
 * for this page and nothing is changed by it: it is a reading, like the rest of the stock features.
 */

/** Counts older than this are not looked at: a store nobody counted for two months has no figure. */
const COUNT_WINDOW_DAYS = 60;

type Source = StockLineDto['source'];
type Estimate = Omit<StockLineDto, 'productName' | 'range' | 'status'> & {
  outletId: string;
};

const statusOf = (qty: number, lowLevel: number): StockLineDto['status'] =>
  qty <= 0 ? 'OUT' : qty <= lowLevel ? 'LOW' : 'OK';

async function loadEstimates(db: Db, now: Date, outletIds: readonly string[] | null) {
  const today = businessDateOf(now);
  const since = addDays(today, -COUNT_WINDOW_DAYS);
  const wanted = outletIds ? [...outletIds] : null;

  const countAt = sql<Date>`case when ${stockCounts.kind} = 'TUTUP'
    then coalesce(${shifts.closedAt}, ${stockCounts.updatedAt}) else ${shifts.openedAt} end`;
  const fromBa = await db
    .selectDistinctOn([shifts.outletId, stockCounts.productId], {
      outletId: shifts.outletId,
      productId: stockCounts.productId,
      qty: stockCounts.qty,
      kind: stockCounts.kind,
      at: countAt.as('at'),
    })
    .from(stockCounts)
    .innerJoin(shifts, eq(shifts.id, stockCounts.shiftId))
    .where(
      and(gte(shifts.businessDate, since), wanted ? inArray(shifts.outletId, wanted) : undefined),
    )
    .orderBy(shifts.outletId, stockCounts.productId, desc(countAt));

  const fromSpv = await db
    .selectDistinctOn([stockVisits.outletId, stockVisitItems.productId], {
      outletId: stockVisits.outletId,
      productId: stockVisitItems.productId,
      qty: stockVisitItems.qty,
      at: stockVisits.recordedAt,
    })
    .from(stockVisitItems)
    .innerJoin(stockVisits, eq(stockVisits.id, stockVisitItems.visitId))
    .where(
      and(
        gte(stockVisits.businessDate, since),
        wanted ? inArray(stockVisits.outletId, wanted) : undefined,
      ),
    )
    .orderBy(stockVisits.outletId, stockVisitItems.productId, desc(stockVisits.recordedAt));

  // the newest count of each store and product, whoever made it
  const base = new Map<
    string,
    { outletId: string; productId: string; qty: number; at: Date; source: Source }
  >();
  const offer = (outletId: string, productId: string, qty: number, at: Date, source: Source) => {
    const key = `${outletId}:${productId}`;
    const kept = base.get(key);
    if (!kept || at > kept.at) base.set(key, { outletId, productId, qty, at, source });
  };
  for (const row of fromBa) {
    offer(
      row.outletId,
      row.productId,
      row.qty,
      new Date(row.at),
      row.kind === 'TUTUP' ? 'BA_CLOSE' : 'BA_OPEN',
    );
  }
  for (const row of fromSpv) offer(row.outletId, row.productId, row.qty, row.at, 'SPV');

  // what was sold after each count
  let oldest: Date | null = null;
  for (const entry of base.values()) if (!oldest || entry.at < oldest) oldest = entry.at;
  const soldRows = oldest
    ? await db
        .select({
          outletId: sales.outletId,
          productId: saleItems.productId,
          qty: saleItems.qty,
          at: sales.serverTime,
        })
        .from(sales)
        .innerJoin(saleItems, eq(saleItems.saleId, sales.id))
        .where(
          and(
            isNull(sales.voidedAt),
            gte(sales.serverTime, oldest),
            outletIds ? inArray(sales.outletId, [...outletIds]) : undefined,
          ),
        )
    : [];
  const soldBy = new Map<string, Array<{ qty: number; at: Date }>>();
  for (const row of soldRows) {
    const key = `${row.outletId}:${row.productId}`;
    const list = soldBy.get(key) ?? [];
    list.push({ qty: row.qty, at: row.at });
    soldBy.set(key, list);
  }

  // units that came in or went out of a store after its last count (D139)
  const movedBy = new Map<string, Array<{ effect: number; at: Date }>>();
  if (oldest) {
    const moves = await db
      .select()
      .from(stockMovements)
      .where(
        and(
          gte(stockMovements.occurredAt, oldest),
          wanted
            ? or(
                inArray(stockMovements.toOutletId, wanted),
                inArray(stockMovements.fromOutletId, wanted),
              )
            : undefined,
        ),
      );
    for (const move of moves) {
      for (const outletId of new Set([move.toOutletId, move.fromOutletId])) {
        if (!outletId) continue;
        const effect = movementEffect(
          {
            kind: move.kind as 'DELIVERY' | 'TRANSFER',
            fromOutletId: move.fromOutletId,
            toOutletId: move.toOutletId,
            qty: move.qty,
          },
          outletId,
        );
        const key = `${outletId}:${move.productId}`;
        const list = movedBy.get(key) ?? [];
        list.push({ effect, at: move.occurredAt });
        movedBy.set(key, list);
      }
    }
  }

  const estimates = new Map<string, Estimate>();
  for (const [key, entry] of base) {
    const sold = (soldBy.get(key) ?? [])
      .filter((s) => s.at > entry.at)
      .reduce((sum, s) => sum + s.qty, 0);
    const moved = (movedBy.get(key) ?? [])
      .filter((m) => m.at > entry.at)
      .reduce((sum, m) => sum + m.effect, 0);
    estimates.set(key, {
      outletId: entry.outletId,
      productId: entry.productId,
      qty: Math.max(0, entry.qty - sold + moved),
      movedSince: moved,
      countedQty: entry.qty,
      soldSince: sold,
      countedAt: entry.at.toISOString(),
      source: entry.source,
    });
  }

  // units sold in the last 14 days per store: slow or fast moving
  const fourteen = new Date(now.getTime() - 14 * 86_400_000);
  const moving = await db
    .select({
      outletId: sales.outletId,
      units: sql<number>`coalesce(sum(${saleItems.qty}), 0)::int`,
    })
    .from(sales)
    .innerJoin(saleItems, eq(saleItems.saleId, sales.id))
    .where(
      and(
        isNull(sales.voidedAt),
        gte(sales.serverTime, fourteen),
        outletIds ? inArray(sales.outletId, [...outletIds]) : undefined,
      ),
    )
    .groupBy(sales.outletId);
  const soldLast14 = new Map(moving.map((m) => [m.outletId, m.units]));
  return { estimates, soldLast14 };
}

function summarize(
  outlet: { id: string; name: string; regionName: string },
  lines: Array<{ qty: number; countedAt: string }>,
  skuTotal: number,
  lowLevel: number,
  classCode: string | null,
  soldLast14: number,
): StoreStockDto {
  let oldestCountAt: string | null = null;
  for (const line of lines)
    if (!oldestCountAt || line.countedAt < oldestCountAt) oldestCountAt = line.countedAt;
  return {
    outletId: outlet.id,
    outletName: outlet.name,
    regionName: outlet.regionName,
    classCode,
    totalQty: lines.reduce((sum, l) => sum + l.qty, 0),
    skuCounted: lines.length,
    skuTotal,
    outCount: lines.filter((l) => l.qty <= 0).length,
    lowCount: lines.filter((l) => l.qty > 0 && l.qty <= lowLevel).length,
    oldestCountAt,
    soldLast14Days: soldLast14,
  };
}

export async function getStoreStockList(
  db: Db,
  now: Date,
  options: { regionId?: string | undefined; q?: string | undefined } = {},
): Promise<StoreStockListDto> {
  const settings = await getSettings(db);
  const lowLevel = settings.low_stock_units;
  const [stores, productRows, classes] = await Promise.all([
    db
      .select({ id: outlets.id, name: outlets.name, regionName: regions.name })
      .from(outlets)
      .innerJoin(regions, eq(regions.id, outlets.regionId))
      .where(
        and(
          eq(outlets.isActive, true),
          options.regionId ? eq(outlets.regionId, options.regionId) : undefined,
          options.q ? ilike(outlets.name, likePattern(options.q)) : undefined,
        ),
      )
      .orderBy(asc(regions.name), asc(outlets.name)),
    db.select({ id: products.id }).from(products).where(eq(products.isActive, true)),
    classifyStores(db, now, { regionId: options.regionId }),
  ]);
  const { estimates, soldLast14 } = await loadEstimates(
    db,
    now,
    stores.map((s) => s.id),
  );
  const active = new Set(productRows.map((p) => p.id));
  const classOf = new Map(classes.stores.map((s) => [s.outletId, s.classCode]));
  const byStore = new Map<string, Estimate[]>();
  for (const estimate of estimates.values()) {
    if (!active.has(estimate.productId)) continue;
    const list = byStore.get(estimate.outletId) ?? [];
    list.push(estimate);
    byStore.set(estimate.outletId, list);
  }
  return {
    generatedAt: now.toISOString(),
    lowLevel,
    stores: stores.map((store) =>
      summarize(
        store,
        byStore.get(store.id) ?? [],
        active.size,
        lowLevel,
        classOf.get(store.id) ?? null,
        soldLast14.get(store.id) ?? 0,
      ),
    ),
  };
}

export async function getStoreStockDetail(
  db: Db,
  now: Date,
  outletId: string,
): Promise<StoreStockDetailDto> {
  const [store] = await db
    .select({ id: outlets.id, name: outlets.name, regionName: regions.name })
    .from(outlets)
    .innerJoin(regions, eq(regions.id, outlets.regionId))
    .where(eq(outlets.id, outletId));
  if (!store) throw new AppError('NOT_FOUND');
  const settings = await getSettings(db);
  const lowLevel = settings.low_stock_units;
  const productRows = await db
    .select({ id: products.id, name: products.name, range: products.range })
    .from(products)
    .where(eq(products.isActive, true))
    .orderBy(asc(products.sortOrder), asc(products.name));
  const { estimates, soldLast14 } = await loadEstimates(db, now, [outletId]);
  const classes = await classifyStores(db, now);
  const lines: StockLineDto[] = [];
  for (const product of productRows) {
    const estimate = estimates.get(`${outletId}:${product.id}`);
    if (!estimate) continue;
    lines.push({
      productId: product.id,
      productName: product.name,
      range: product.range,
      qty: estimate.qty,
      countedQty: estimate.countedQty,
      soldSince: estimate.soldSince,
      movedSince: estimate.movedSince,
      countedAt: estimate.countedAt,
      source: estimate.source,
      status: statusOf(estimate.qty, lowLevel),
    });
  }
  lines.sort((a, b) => a.qty - b.qty || a.productName.localeCompare(b.productName));
  return {
    generatedAt: now.toISOString(),
    lowLevel,
    store: summarize(
      store,
      lines,
      productRows.length,
      lowLevel,
      classes.stores.find((s) => s.outletId === outletId)?.classCode ?? null,
      soldLast14.get(outletId) ?? 0,
    ),
    lines,
  };
}

/** One product across the stores: where it is out and where there is plenty, to move stock. */
export async function getProductStock(
  db: Db,
  now: Date,
  productId: string,
  options: { regionId?: string | undefined } = {},
): Promise<ProductStockDto> {
  const [product] = await db
    .select({ id: products.id, name: products.name, range: products.range })
    .from(products)
    .where(eq(products.id, productId));
  if (!product) throw new AppError('NOT_FOUND');
  const settings = await getSettings(db);
  const stores = await db
    .select({ id: outlets.id, name: outlets.name, regionName: regions.name })
    .from(outlets)
    .innerJoin(regions, eq(regions.id, outlets.regionId))
    .where(
      and(
        eq(outlets.isActive, true),
        options.regionId ? eq(outlets.regionId, options.regionId) : undefined,
      ),
    );
  const { estimates, soldLast14 } = await loadEstimates(
    db,
    now,
    stores.map((s) => s.id),
  );
  const fourteen = new Date(now.getTime() - 14 * 86_400_000);
  const soldRows = await db
    .select({
      outletId: sales.outletId,
      units: sql<number>`coalesce(sum(${saleItems.qty}), 0)::int`,
    })
    .from(sales)
    .innerJoin(saleItems, eq(saleItems.saleId, sales.id))
    .where(
      and(
        isNull(sales.voidedAt),
        eq(saleItems.productId, productId),
        gte(sales.serverTime, fourteen),
        inArray(
          sales.outletId,
          stores.map((s) => s.id),
        ),
      ),
    )
    .groupBy(sales.outletId);
  const soldOfProduct = new Map(soldRows.map((r) => [r.outletId, r.units]));
  const rows: ProductStockDto['stores'] = [];
  for (const store of stores) {
    const estimate = estimates.get(`${store.id}:${productId}`);
    if (!estimate) continue;
    rows.push({
      outletId: store.id,
      outletName: store.name,
      regionName: store.regionName,
      qty: estimate.qty,
      status: statusOf(estimate.qty, settings.low_stock_units),
      soldLast14Days: soldLast14.get(store.id) ?? 0,
      productSold14Days: soldOfProduct.get(store.id) ?? 0,
      countedAt: estimate.countedAt,
    });
  }
  rows.sort((a, b) => a.qty - b.qty || a.outletName.localeCompare(b.outletName));
  return {
    lowLevel: settings.low_stock_units,
    productId: product.id,
    productName: product.name,
    range: product.range,
    stores: rows,
  };
}

/** Every store and product with a count, for the Excel export: one estimate pass for all stores. */
export async function getAllStockLines(db: Db, now: Date) {
  const settings = await getSettings(db);
  const [stores, productRows] = await Promise.all([
    db
      .select({ id: outlets.id, name: outlets.name, regionName: regions.name })
      .from(outlets)
      .innerJoin(regions, eq(regions.id, outlets.regionId))
      .where(eq(outlets.isActive, true))
      .orderBy(asc(regions.name), asc(outlets.name)),
    db
      .select({ id: products.id, name: products.name, range: products.range })
      .from(products)
      .where(eq(products.isActive, true))
      .orderBy(asc(products.sortOrder), asc(products.name)),
  ]);
  const { estimates } = await loadEstimates(db, now, null);
  const lines: Array<{
    outletName: string;
    regionName: string;
    productName: string;
    range: string;
    qty: number;
    countedQty: number;
    soldSince: number;
    movedSince: number;
    countedAt: string;
    source: Source;
    status: StockLineDto['status'];
  }> = [];
  for (const store of stores) {
    for (const product of productRows) {
      const e = estimates.get(`${store.id}:${product.id}`);
      if (!e) continue;
      lines.push({
        outletName: store.name,
        regionName: store.regionName,
        productName: product.name,
        range: product.range,
        qty: e.qty,
        countedQty: e.countedQty,
        soldSince: e.soldSince,
        movedSince: e.movedSince,
        countedAt: e.countedAt,
        source: e.source,
        status: statusOf(e.qty, settings.low_stock_units),
      });
    }
  }
  return lines;
}
