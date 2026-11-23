import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  max,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { businessDateOf } from '@/domain/dates';
import { AppError } from '@/domain/errors';
import {
  browsingOf,
  buildFunnel,
  daysBetween,
  isLowStock,
  stockWatchStatus,
  trafficProblem,
} from '@/domain/field';
import { resolveOccurredAt, syncLagMinutes } from '@/domain/shift';
import type {
  LastCountsDto,
  StockVisitBody,
  StockVisitDetailDto,
  StockVisitDto,
  StockWatchDto,
  TrafficBody,
  TrafficDayDto,
  TrafficListDto,
  TrafficTodayDto,
} from '@/lib/api-schemas-field';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db, Tx } from '../db/client';
import { PG_UNIQUE_VIOLATION, pgCode } from '../db/errors';
import { newId } from '../db/ids';
import {
  outlets,
  products,
  regions,
  saleItems,
  sales,
  shifts,
  stockVisitItems,
  stockVisits,
  trafficReports,
  users,
} from '../db/schema';
import { decodeCursor, encodeCursor } from '../http/cursor';
import { getSettings } from './settings';
import type { Actor } from './users';

/** Most days one Data Traffic list holds; the funnel always covers all of them. */
export const MAX_TRAFFIC_DAYS = 1000;

type TrafficRow = typeof trafficReports.$inferSelect;
const recorder = alias(users, 'recorder');

const trailOf = (row: TrafficRow, recordedByName: string) => ({
  capturedAt: row.capturedAt.toISOString(),
  recordedAt: row.recordedAt.toISOString(),
  recordedByName,
  late: row.late,
});

/** Purchases and units a shift's sales log shows, voided sales left out. */
async function uriageOf(
  db: Db | Tx,
  shiftIds: string[],
): Promise<Map<string, { transactions: number; units: number }>> {
  const result = new Map<string, { transactions: number; units: number }>();
  if (shiftIds.length === 0) return result;
  const rows = await db
    .select({
      shiftId: sales.shiftId,
      transactions: sql<number>`count(distinct ${sales.id})::int`,
      units: sql<number>`coalesce(sum(${saleItems.qty}), 0)::int`,
    })
    .from(sales)
    .leftJoin(saleItems, eq(saleItems.saleId, sales.id))
    .where(and(inArray(sales.shiftId, shiftIds), isNull(sales.voidedAt)))
    .groupBy(sales.shiftId);
  for (const row of rows) result.set(row.shiftId, row);
  return result;
}

/** The newest revision of each shift, with who recorded it. */
async function newestRevisions(
  db: Db | Tx,
  shiftIds: string[],
): Promise<Map<string, { row: TrafficRow; by: string; revisions: number }>> {
  const result = new Map<string, { row: TrafficRow; by: string; revisions: number }>();
  if (shiftIds.length === 0) return result;
  const newest = db
    .select({ shiftId: trafficReports.shiftId, revision: max(trafficReports.revision).as('rev') })
    .from(trafficReports)
    .where(inArray(trafficReports.shiftId, shiftIds))
    .groupBy(trafficReports.shiftId)
    .as('newest');
  const rows = await db
    .select({ row: trafficReports, by: recorder.fullName, revisions: newest.revision })
    .from(trafficReports)
    .innerJoin(
      newest,
      and(eq(newest.shiftId, trafficReports.shiftId), eq(newest.revision, trafficReports.revision)),
    )
    .innerJoin(recorder, eq(recorder.id, trafficReports.recordedBy));
  for (const r of rows) {
    result.set(r.row.shiftId, { row: r.row, by: r.by, revisions: Number(r.revisions ?? 1) });
  }
  return result;
}

/**
 * The DA records Data Traffic for their work day. Every save is a new revision (the figures are
 * running totals the DA keeps up to date); the newest is the current figure, the earlier ones stay
 * as the trail. Idempotent on the client id, so a retry from the offline queue adds nothing.
 */
export async function saveTraffic(
  db: Db,
  context: RequestContext,
  actor: Actor,
  input: TrafficBody,
  now: Date,
): Promise<TrafficTodayDto> {
  const problem = trafficProblem(input);
  if (problem) {
    throw new AppError('VALIDATION_FAILED', {
      fields: [
        {
          path: problem === 'approached_over_visitors' ? 'approached' : 'browsing',
          message: 'more_than_visitors',
        },
      ],
    });
  }
  const [dupe] = await db
    .select({ baId: trafficReports.baId })
    .from(trafficReports)
    .where(eq(trafficReports.clientUuid, input.clientUuid));
  if (dupe) {
    if (dupe.baId !== actor.id) throw new AppError('CONFLICT', { field: 'clientUuid' });
    return trafficToday(db, actor, now);
  }

  const settings = await getSettings(db);
  const clientTime = input.clientTime ? new Date(input.clientTime) : null;
  const { occurredAt } = resolveOccurredAt(clientTime, now);
  const date = businessDateOf(occurredAt);
  const lag = syncLagMinutes(clientTime, now);
  const late = lag !== null && lag > settings.late_sync_minutes;

  try {
    await db.transaction(async (tx) => {
      const [shift] = await tx
        .select()
        .from(shifts)
        .where(and(eq(shifts.baId, actor.id), eq(shifts.businessDate, date)))
        .for('update');
      if (!shift) throw new AppError('SHIFT_NOT_OPEN');
      const [last] = await tx
        .select({ revision: max(trafficReports.revision) })
        .from(trafficReports)
        .where(eq(trafficReports.shiftId, shift.id));
      const revision = (last?.revision ?? 0) + 1;
      const id = newId();
      await tx.insert(trafficReports).values({
        id,
        clientUuid: input.clientUuid,
        shiftId: shift.id,
        revision,
        baId: shift.baId,
        outletId: shift.outletId,
        businessDate: shift.businessDate,
        visitors: input.visitors,
        approached: input.approached,
        browsing: input.browsing,
        storeUriageTransactions: input.storeUriageTransactions ?? null,
        note: input.note || null,
        stockOutNote: input.stockOutNote || null,
        competitorActivity: input.competitorActivity || null,
        competitorTags: [...new Set(input.competitorTags ?? [])],
        capturedAt: occurredAt,
        recordedAt: now,
        recordedBy: actor.id,
        late,
        isDummy: shift.isDummy,
      });
      await writeAudit(tx, context, {
        action: 'traffic.saved',
        entityType: 'traffic_report',
        entityId: id,
        after: {
          shiftId: shift.id,
          revision,
          visitors: input.visitors,
          approached: input.approached,
          browsing: input.browsing,
          storeUriageTransactions: input.storeUriageTransactions ?? null,
          stockOutNote: input.stockOutNote || null,
          competitorActivity: input.competitorActivity || null,
          competitorTags: input.competitorTags ?? [],
        },
      });
    });
  } catch (error) {
    if (pgCode(error) === PG_UNIQUE_VIOLATION) {
      const [again] = await db
        .select({ baId: trafficReports.baId })
        .from(trafficReports)
        .where(eq(trafficReports.clientUuid, input.clientUuid));
      if (again && again.baId === actor.id) return trafficToday(db, actor, now);
    }
    throw error;
  }
  return trafficToday(db, actor, now);
}

/** The DA's own Data Traffic screen: the current figures of today and the sales count beside them. */
export async function trafficToday(db: Db, actor: Actor, now: Date): Promise<TrafficTodayDto> {
  const [shift] = await db
    .select({
      id: shifts.id,
      status: shifts.status,
      outletName: outlets.name,
    })
    .from(shifts)
    .innerJoin(outlets, eq(outlets.id, shifts.outletId))
    .where(and(eq(shifts.baId, actor.id), eq(shifts.businessDate, businessDateOf(now))));
  if (!shift) {
    return { shift: null, current: null, trail: null, uriageTransactions: 0, uriageUnits: 0 };
  }
  const newest = (await newestRevisions(db, [shift.id])).get(shift.id);
  const uriage = (await uriageOf(db, [shift.id])).get(shift.id);
  return {
    shift: { id: shift.id, outletName: shift.outletName, status: shift.status },
    current: newest
      ? {
          revision: newest.row.revision,
          visitors: newest.row.visitors,
          approached: newest.row.approached,
          browsing: browsingOf(newest.row),
          storeUriageTransactions: newest.row.storeUriageTransactions,
          note: newest.row.note,
          stockOutNote: newest.row.stockOutNote,
          competitorActivity: newest.row.competitorActivity,
          competitorTags: newest.row.competitorTags,
        }
      : null,
    trail: newest ? trailOf(newest.row, newest.by) : null,
    uriageTransactions: uriage?.transactions ?? 0,
    uriageUnits: uriage?.units ?? 0,
  };
}

export type TrafficFilters = {
  from: string;
  to: string;
  regionId?: string | undefined;
  outletId?: string | undefined;
  baId?: string | undefined;
};

/**
 * Staff view of Data Traffic: one row per work day (DA at an outlet) with the newest figures, the
 * Uriage purchases from the DA's own sales log beside them, and the funnel over all those days.
 */
export async function listTraffic(db: Db, filters: TrafficFilters): Promise<TrafficListDto> {
  const conditions: SQL[] = [
    gte(shifts.businessDate, filters.from),
    lte(shifts.businessDate, filters.to),
  ];
  if (filters.baId) conditions.push(eq(shifts.baId, filters.baId));
  if (filters.outletId) conditions.push(eq(shifts.outletId, filters.outletId));
  if (filters.regionId) conditions.push(eq(outlets.regionId, filters.regionId));
  const baUser = alias(users, 'ba_user');
  const shiftRows = await db
    .select({
      shiftId: shifts.id,
      businessDate: shifts.businessDate,
      baId: shifts.baId,
      baName: baUser.fullName,
      outletId: shifts.outletId,
      outletName: outlets.name,
      regionName: regions.name,
    })
    .from(shifts)
    .innerJoin(baUser, eq(baUser.id, shifts.baId))
    .innerJoin(outlets, eq(outlets.id, shifts.outletId))
    .innerJoin(regions, eq(regions.id, outlets.regionId))
    .where(and(...conditions))
    .orderBy(desc(shifts.businessDate), asc(baUser.fullName))
    .limit(MAX_TRAFFIC_DAYS + 1);
  const truncated = shiftRows.length > MAX_TRAFFIC_DAYS;
  const rows = truncated ? shiftRows.slice(0, MAX_TRAFFIC_DAYS) : shiftRows;
  const ids = rows.map((r) => r.shiftId);
  const [newest, uriage] = await Promise.all([newestRevisions(db, ids), uriageOf(db, ids)]);

  const days: TrafficDayDto[] = rows.map((r) => {
    const n = newest.get(r.shiftId);
    const u = uriage.get(r.shiftId);
    return {
      shiftId: r.shiftId,
      businessDate: r.businessDate,
      baId: r.baId,
      baName: r.baName,
      outletId: r.outletId,
      outletName: r.outletName,
      regionName: r.regionName,
      current: n
        ? {
            revision: n.row.revision,
            visitors: n.row.visitors,
            approached: n.row.approached,
            browsing: browsingOf(n.row),
            storeUriageTransactions: n.row.storeUriageTransactions,
            note: n.row.note,
            stockOutNote: n.row.stockOutNote,
            competitorActivity: n.row.competitorActivity,
            competitorTags: n.row.competitorTags,
          }
        : null,
      trail: n ? trailOf(n.row, n.by) : null,
      revisions: n?.revisions ?? 0,
      uriageTransactions: u?.transactions ?? 0,
      uriageUnits: u?.units ?? 0,
    };
  });
  return {
    funnel: buildFunnel(days),
    days,
    truncated,
  };
}

/** Every saved version of one day's figures, newest first (the trail behind the current numbers). */
export async function trafficRevisions(db: Db, shiftId: string) {
  const rows = await db
    .select({ row: trafficReports, by: recorder.fullName })
    .from(trafficReports)
    .innerJoin(recorder, eq(recorder.id, trafficReports.recordedBy))
    .where(eq(trafficReports.shiftId, shiftId))
    .orderBy(desc(trafficReports.revision));
  return {
    items: rows.map(({ row, by }) => ({
      revision: row.revision,
      visitors: row.visitors,
      approached: row.approached,
      browsing: browsingOf(row),
      storeUriageTransactions: row.storeUriageTransactions,
      note: row.note,
      stockOutNote: row.stockOutNote,
      competitorActivity: row.competitorActivity,
      competitorTags: row.competitorTags,
      trail: trailOf(row, by),
    })),
  };
}

// ---------------------------------------------------------------------------------------------
// Stock visits
// ---------------------------------------------------------------------------------------------

const visitor = alias(users, 'visitor');

type VisitRow = typeof stockVisits.$inferSelect;
function toVisitDto(
  row: VisitRow,
  outletName: string,
  regionName: string,
  visitedByName: string,
): StockVisitDto {
  return {
    id: row.id,
    outletId: row.outletId,
    outletName,
    regionName,
    businessDate: row.businessDate,
    visitedById: row.visitedBy,
    visitedByName,
    restockAdvised: row.restockAdvised,
    note: row.note,
    itemCount: row.itemCount,
    lowCount: row.lowCount,
    lowLevel: row.lowLevel,
    capturedAt: row.capturedAt.toISOString(),
    recordedAt: row.recordedAt.toISOString(),
    late: row.late,
  };
}

async function visitById(db: Db | Tx, id: string): Promise<StockVisitDto> {
  const [r] = await db
    .select({
      row: stockVisits,
      outletName: outlets.name,
      regionName: regions.name,
      by: visitor.fullName,
    })
    .from(stockVisits)
    .innerJoin(outlets, eq(outlets.id, stockVisits.outletId))
    .innerJoin(regions, eq(regions.id, outlets.regionId))
    .innerJoin(visitor, eq(visitor.id, stockVisits.visitedBy))
    .where(eq(stockVisits.id, id));
  if (!r) throw new AppError('NOT_FOUND');
  return toVisitDto(r.row, r.outletName, r.regionName, r.by);
}

/**
 * A supervisor (or the Manager) records what is on the shelf at one shop, for the products they
 * counted. It is a reading, not stock management: nothing else changes. The low stock level of
 * that moment is stored with the visit, so a later change of the setting never rewrites history.
 * Idempotent on the client id.
 */
export async function createStockVisit(
  db: Db,
  context: RequestContext,
  actor: Actor,
  input: StockVisitBody,
  now: Date,
): Promise<StockVisitDto> {
  const [dupe] = await db
    .select({ id: stockVisits.id, by: stockVisits.visitedBy })
    .from(stockVisits)
    .where(eq(stockVisits.clientUuid, input.clientUuid));
  if (dupe) {
    if (dupe.by !== actor.id) throw new AppError('CONFLICT', { field: 'clientUuid' });
    return visitById(db, dupe.id);
  }

  const settings = await getSettings(db);
  const seen = new Set<string>();
  for (const line of input.items) {
    if (seen.has(line.productId)) {
      throw new AppError('VALIDATION_FAILED', {
        fields: [{ path: `items.${line.productId}`, message: 'duplicate' }],
      });
    }
    seen.add(line.productId);
  }
  const tooMany = input.items.filter((l) => l.qty > settings.max_stock_qty);
  if (tooMany.length > 0) {
    throw new AppError('VALIDATION_FAILED', {
      fields: tooMany.map((l) => ({ path: `items.${l.productId}.qty`, message: 'too_large' })),
    });
  }
  const clientTime = input.clientTime ? new Date(input.clientTime) : null;
  const { occurredAt } = resolveOccurredAt(clientTime, now);
  const lag = syncLagMinutes(clientTime, now);
  const late = lag !== null && lag > settings.late_sync_minutes;
  const lowCount = input.items.filter((l) => isLowStock(l.qty, settings.low_stock_units)).length;

  try {
    const id = await db.transaction(async (tx) => {
      const [outlet] = await tx
        .select({ id: outlets.id, isActive: outlets.isActive, isDummy: outlets.isDummy })
        .from(outlets)
        .where(eq(outlets.id, input.outletId));
      if (!outlet) throw new AppError('NOT_FOUND');
      if (!outlet.isActive)
        throw new AppError('VALIDATION_FAILED', {
          fields: [{ path: 'outletId', message: 'inactive' }],
        });
      const found = await tx
        .select({ id: products.id, isActive: products.isActive })
        .from(products)
        .where(
          inArray(
            products.id,
            input.items.map((l) => l.productId),
          ),
        );
      const active = new Set(found.filter((p) => p.isActive).map((p) => p.id));
      const bad = input.items.filter((l) => !active.has(l.productId));
      if (bad.length > 0) {
        throw new AppError('PRODUCT_INACTIVE', { productIds: bad.map((l) => l.productId) });
      }
      const visitId = newId();
      await tx.insert(stockVisits).values({
        id: visitId,
        clientUuid: input.clientUuid,
        outletId: input.outletId,
        businessDate: businessDateOf(occurredAt),
        visitedBy: actor.id,
        restockAdvised: input.restockAdvised,
        note: input.note || null,
        itemCount: input.items.length,
        lowCount,
        lowLevel: settings.low_stock_units,
        capturedAt: occurredAt,
        recordedAt: now,
        late,
        isDummy: outlet.isDummy,
      });
      await tx
        .insert(stockVisitItems)
        .values(input.items.map((l) => ({ visitId, productId: l.productId, qty: l.qty })));
      await writeAudit(tx, context, {
        action: 'stock_visit.created',
        entityType: 'stock_visit',
        entityId: visitId,
        after: {
          outletId: input.outletId,
          items: input.items.length,
          low: lowCount,
          restockAdvised: input.restockAdvised,
        },
      });
      return visitId;
    });
    return visitById(db, id);
  } catch (error) {
    if (pgCode(error) === PG_UNIQUE_VIOLATION) {
      const [again] = await db
        .select({ id: stockVisits.id, by: stockVisits.visitedBy })
        .from(stockVisits)
        .where(eq(stockVisits.clientUuid, input.clientUuid));
      if (again && again.by === actor.id) return visitById(db, again.id);
    }
    throw error;
  }
}

export async function getStockVisit(db: Db, id: string): Promise<StockVisitDetailDto> {
  const visit = await visitById(db, id);
  const items = await db
    .select({
      productId: products.id,
      productName: products.name,
      range: products.range,
      qty: stockVisitItems.qty,
    })
    .from(stockVisitItems)
    .innerJoin(products, eq(products.id, stockVisitItems.productId))
    .where(eq(stockVisitItems.visitId, id))
    .orderBy(asc(stockVisitItems.qty), asc(products.sortOrder));
  return {
    ...visit,
    items: items.map((i) => ({ ...i, low: isLowStock(i.qty, visit.lowLevel) })),
  };
}

export type StockVisitFilters = {
  from?: string | undefined;
  to?: string | undefined;
  regionId?: string | undefined;
  outletId?: string | undefined;
  limit: number;
  cursor?: string | undefined;
};

export async function listStockVisits(
  db: Db,
  filters: StockVisitFilters,
): Promise<{ items: StockVisitDto[]; nextCursor: string | null }> {
  const conditions: SQL[] = [];
  if (filters.from) conditions.push(gte(stockVisits.businessDate, filters.from));
  if (filters.to) conditions.push(lte(stockVisits.businessDate, filters.to));
  if (filters.outletId) conditions.push(eq(stockVisits.outletId, filters.outletId));
  if (filters.regionId) conditions.push(eq(outlets.regionId, filters.regionId));
  if (filters.cursor) {
    const [time, id] = decodeCursor(filters.cursor, 2) as [string, string];
    const after = or(
      lt(stockVisits.recordedAt, new Date(time)),
      and(eq(stockVisits.recordedAt, new Date(time)), lt(stockVisits.id, id)),
    );
    if (after) conditions.push(after);
  }
  const rows = await db
    .select({
      row: stockVisits,
      outletName: outlets.name,
      regionName: regions.name,
      by: visitor.fullName,
    })
    .from(stockVisits)
    .innerJoin(outlets, eq(outlets.id, stockVisits.outletId))
    .innerJoin(regions, eq(regions.id, outlets.regionId))
    .innerJoin(visitor, eq(visitor.id, stockVisits.visitedBy))
    .where(and(...conditions))
    .orderBy(desc(stockVisits.recordedAt), desc(stockVisits.id))
    .limit(filters.limit + 1);
  const hasMore = rows.length > filters.limit;
  const pageRows = hasMore ? rows.slice(0, filters.limit) : rows;
  const items = pageRows.map((r) => toVisitDto(r.row, r.outletName, r.regionName, r.by));
  const last = items[items.length - 1];
  return { items, nextCursor: hasMore && last ? encodeCursor([last.recordedAt, last.id]) : null };
}

/** The newest visit of an outlet and its counts, so the next visit starts from what was there. */
export async function lastStockCounts(db: Db, outletId: string): Promise<LastCountsDto> {
  const [latest] = await db
    .select({ id: stockVisits.id })
    .from(stockVisits)
    .where(eq(stockVisits.outletId, outletId))
    .orderBy(desc(stockVisits.recordedAt), desc(stockVisits.id))
    .limit(1);
  if (!latest) return { visit: null, counts: [] };
  const [visit, items] = await Promise.all([
    visitById(db, latest.id),
    db
      .select({ productId: stockVisitItems.productId, qty: stockVisitItems.qty })
      .from(stockVisitItems)
      .where(eq(stockVisitItems.visitId, latest.id)),
  ]);
  return { visit, counts: items };
}

/**
 * The Manager's watch list: every active shop with its newest stock visit and a status that says
 * whether Guardian should be asked to restock (see stockWatchStatus). Shops that need action come
 * first.
 */
export async function stockWatch(
  db: Db,
  filters: { regionId?: string | undefined },
  now: Date,
): Promise<StockWatchDto> {
  const settings = await getSettings(db);
  const conditions: SQL[] = [eq(outlets.isActive, true)];
  if (filters.regionId) conditions.push(eq(outlets.regionId, filters.regionId));
  const shops = await db
    .select({ id: outlets.id, name: outlets.name, regionName: regions.name })
    .from(outlets)
    .innerJoin(regions, eq(regions.id, outlets.regionId))
    .where(and(...conditions))
    .orderBy(asc(regions.name), asc(outlets.name));
  if (shops.length === 0) {
    return {
      rows: [],
      lowLevel: settings.low_stock_units,
      staleDays: settings.stock_visit_stale_days,
    };
  }
  const shopIds = shops.map((s) => s.id);
  const newest = db
    .select({ outletId: stockVisits.outletId, at: max(stockVisits.recordedAt).as('at') })
    .from(stockVisits)
    .where(inArray(stockVisits.outletId, shopIds))
    .groupBy(stockVisits.outletId)
    .as('newest');
  const latest = await db
    .select({ row: stockVisits, by: visitor.fullName })
    .from(stockVisits)
    .innerJoin(
      newest,
      and(eq(newest.outletId, stockVisits.outletId), eq(newest.at, stockVisits.recordedAt)),
    )
    .innerJoin(visitor, eq(visitor.id, stockVisits.visitedBy));
  const byOutlet = new Map(latest.map((l) => [l.row.outletId, l]));
  const lowRows = latest.length
    ? await db
        .select({
          visitId: stockVisitItems.visitId,
          productName: products.name,
          qty: stockVisitItems.qty,
        })
        .from(stockVisitItems)
        .innerJoin(products, eq(products.id, stockVisitItems.productId))
        .where(
          and(
            inArray(
              stockVisitItems.visitId,
              latest.map((l) => l.row.id),
            ),
            sql`${stockVisitItems.qty} <= (select ${stockVisits.lowLevel} from ${stockVisits} where ${stockVisits.id} = ${stockVisitItems.visitId})`,
          ),
        )
        .orderBy(asc(stockVisitItems.qty), asc(products.name))
    : [];
  const lowByVisit = new Map<string, Array<{ productName: string; qty: number }>>();
  for (const l of lowRows) {
    const list = lowByVisit.get(l.visitId) ?? [];
    list.push({ productName: l.productName, qty: l.qty });
    lowByVisit.set(l.visitId, list);
  }

  const today = businessDateOf(now);
  const ORDER = { RESTOCK: 0, LOW: 1, NONE: 2, STALE: 3, OK: 4 } as const;
  const rows = shops.map((shop) => {
    const found = byOutlet.get(shop.id);
    const visit = found ? toVisitDto(found.row, shop.name, shop.regionName, found.by) : null;
    const daysSince = found ? daysBetween(found.row.businessDate, today) : null;
    return {
      outletId: shop.id,
      outletName: shop.name,
      regionName: shop.regionName,
      status: stockWatchStatus(found?.row ?? null, daysSince, settings.stock_visit_stale_days),
      visit,
      lowItems: found ? (lowByVisit.get(found.row.id) ?? []) : [],
      daysSince,
    };
  });
  rows.sort(
    (a, b) =>
      ORDER[a.status] - ORDER[b.status] ||
      a.regionName.localeCompare(b.regionName) ||
      a.outletName.localeCompare(b.outletName),
  );
  return { rows, lowLevel: settings.low_stock_units, staleDays: settings.stock_visit_stale_days };
}
