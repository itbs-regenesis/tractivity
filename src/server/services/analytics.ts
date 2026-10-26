import { and, count, desc, eq, gte, isNull, lte, ne, type SQL, sql } from 'drizzle-orm';
import {
  addDays,
  type BusinessDate,
  businessDateOf,
  daysBetween,
  eachDay,
  monthOfDate,
  parseBusinessDate,
  weekStartOf,
} from '@/domain/dates';
import { AppError } from '@/domain/errors';
import type {
  AnalyticsQuery,
  BaRankDto,
  LiveDto,
  MonthlyAverageDto,
  OutletRankDto,
  OverviewDto,
  ProductRankDto,
  RegionRankDto,
  TrendPointDto,
} from '@/lib/api-schemas-dash';
import type { Db } from '../db/client';
import {
  anomalyFlags,
  baRegions,
  guardianReports,
  outlets,
  products,
  regions,
  saleItems,
  sales,
  shifts,
  users,
} from '../db/schema';

const MAX_RANGE_DAYS = 800;

/** The date range must be real, ordered and not absurdly long (a typo should not scan years). */
export function checkRange(from: string, to: string): { from: BusinessDate; to: BusinessDate } {
  let a: BusinessDate;
  let b: BusinessDate;
  try {
    a = parseBusinessDate(from);
    b = parseBusinessDate(to);
  } catch {
    throw new AppError('VALIDATION_FAILED', { fields: [{ path: 'from', message: 'bad_date' }] });
  }
  if (b < a || daysBetween(a, b) > MAX_RANGE_DAYS) {
    throw new AppError('VALIDATION_FAILED', { fields: [{ path: 'to', message: 'bad_range' }] });
  }
  return { from: a, to: b };
}

type Filter = {
  from: string;
  to: string;
  regionId?: string | undefined;
  outletId?: string | undefined;
  baId?: string | undefined;
};

/** Conditions on a query that joins sales to outlets. Voided sales never count. */
const saleWhere = (f: Filter): SQL | undefined =>
  and(
    gte(sales.businessDate, f.from),
    lte(sales.businessDate, f.to),
    isNull(sales.voidedAt),
    f.baId ? eq(sales.baId, f.baId) : undefined,
    f.outletId ? eq(sales.outletId, f.outletId) : undefined,
    f.regionId ? eq(outlets.regionId, f.regionId) : undefined,
  );

/** The same filter for a query that joins shifts to outlets. */
const shiftWhere = (f: Filter): SQL | undefined =>
  and(
    gte(shifts.businessDate, f.from),
    lte(shifts.businessDate, f.to),
    f.baId ? eq(shifts.baId, f.baId) : undefined,
    f.outletId ? eq(shifts.outletId, f.outletId) : undefined,
    f.regionId ? eq(outlets.regionId, f.regionId) : undefined,
  );

const unitsSql = sql<number>`coalesce(sum(${saleItems.qty}), 0)::int`;
const salesCountSql = sql<number>`count(distinct ${sales.id})::int`;

async function totals(db: Db, f: Filter) {
  const [sold] = await db
    .select({ units: unitsSql, transactions: salesCountSql })
    .from(sales)
    .innerJoin(outlets, eq(outlets.id, sales.outletId))
    .leftJoin(saleItems, eq(saleItems.saleId, sales.id))
    .where(saleWhere(f));
  const [days] = await db
    .select({ activeDays: count(), activeBas: sql<number>`count(distinct ${shifts.baId})::int` })
    .from(shifts)
    .innerJoin(outlets, eq(outlets.id, shifts.outletId))
    .where(shiftWhere(f));
  return {
    units: sold?.units ?? 0,
    transactions: sold?.transactions ?? 0,
    activeDays: days?.activeDays ?? 0,
    activeBas: days?.activeBas ?? 0,
  };
}

const ratio = (a: number, b: number): number => (b === 0 ? 0 : a / b);

export async function overview(db: Db, f: AnalyticsQuery): Promise<OverviewDto> {
  const { from, to } = checkRange(f.from, f.to);
  const filter = { ...f, from, to };
  const length = daysBetween(from, to) + 1;
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(length - 1));
  const [now, before] = await Promise.all([
    totals(db, filter),
    totals(db, { ...filter, from: prevFrom, to: prevTo }),
  ]);

  const months = [...new Set(eachDay(from, to).map((d) => monthOfDate(d)))];
  const finals = new Set(
    (
      await db
        .select({ month: guardianReports.month })
        .from(guardianReports)
        .where(eq(guardianReports.status, 'FINAL'))
    ).map((r) => r.month),
  );
  return {
    units: now.units,
    transactions: now.transactions,
    unitsPerTransaction: ratio(now.units, now.transactions),
    activeBas: now.activeBas,
    activeDays: now.activeDays,
    unitsPerActiveDay: ratio(now.units, now.activeDays),
    previous: {
      units: before.units,
      transactions: before.transactions,
      activeDays: before.activeDays,
    },
    months: months.map((month) => ({ month, status: finals.has(month) ? 'FINAL' : 'SEMENTARA' })),
  };
}

export async function rankBas(db: Db, f: AnalyticsQuery): Promise<BaRankDto[]> {
  const { from, to } = checkRange(f.from, f.to);
  const filter = { ...f, from, to };
  const sold = await db
    .select({ baId: sales.baId, units: unitsSql, transactions: salesCountSql })
    .from(sales)
    .innerJoin(outlets, eq(outlets.id, sales.outletId))
    .leftJoin(saleItems, eq(saleItems.saleId, sales.id))
    .where(saleWhere(filter))
    .groupBy(sales.baId);
  const days = await db
    .select({ baId: shifts.baId, activeDays: count() })
    .from(shifts)
    .innerJoin(outlets, eq(outlets.id, shifts.outletId))
    .where(shiftWhere(filter))
    .groupBy(shifts.baId);
  const ids = [...new Set([...sold.map((s) => s.baId), ...days.map((d) => d.baId)])];
  if (ids.length === 0) return [];
  const people = await db
    .select({ id: users.id, name: users.fullName, regionName: regions.name })
    .from(users)
    .leftJoin(baRegions, eq(baRegions.baId, users.id))
    .leftJoin(regions, eq(regions.id, baRegions.regionId));
  const byId = new Map(people.map((p) => [p.id, p]));
  const soldMap = new Map(sold.map((s) => [s.baId, s]));
  const dayMap = new Map(days.map((d) => [d.baId, d.activeDays]));
  return ids
    .map((baId) => {
      const s = soldMap.get(baId);
      const activeDays = dayMap.get(baId) ?? 0;
      const units = s?.units ?? 0;
      return {
        baId,
        baName: byId.get(baId)?.name ?? '',
        regionName: byId.get(baId)?.regionName ?? null,
        units,
        transactions: s?.transactions ?? 0,
        activeDays,
        unitsPerActiveDay: ratio(units, activeDays),
      };
    })
    .sort((a, b) => b.units - a.units || a.baName.localeCompare(b.baName));
}

export async function rankOutlets(db: Db, f: AnalyticsQuery): Promise<OutletRankDto[]> {
  const { from, to } = checkRange(f.from, f.to);
  const filter = { ...f, from, to };
  const sold = await db
    .select({ outletId: sales.outletId, units: unitsSql, transactions: salesCountSql })
    .from(sales)
    .innerJoin(outlets, eq(outlets.id, sales.outletId))
    .leftJoin(saleItems, eq(saleItems.saleId, sales.id))
    .where(saleWhere(filter))
    .groupBy(sales.outletId);
  const days = await db
    .select({ outletId: shifts.outletId, activeDays: count() })
    .from(shifts)
    .innerJoin(outlets, eq(outlets.id, shifts.outletId))
    .where(shiftWhere(filter))
    .groupBy(shifts.outletId);
  const ids = [...new Set([...sold.map((s) => s.outletId), ...days.map((d) => d.outletId)])];
  if (ids.length === 0) return [];
  const names = new Map(
    (
      await db
        .select({ id: outlets.id, name: outlets.name, regionName: regions.name })
        .from(outlets)
        .innerJoin(regions, eq(regions.id, outlets.regionId))
    ).map((o) => [o.id, o]),
  );
  const soldMap = new Map(sold.map((s) => [s.outletId, s]));
  const dayMap = new Map(days.map((d) => [d.outletId, d.activeDays]));
  return ids
    .map((outletId) => ({
      outletId,
      outletName: names.get(outletId)?.name ?? '',
      regionName: names.get(outletId)?.regionName ?? '',
      units: soldMap.get(outletId)?.units ?? 0,
      transactions: soldMap.get(outletId)?.transactions ?? 0,
      activeDays: dayMap.get(outletId) ?? 0,
    }))
    .sort((a, b) => b.units - a.units || a.outletName.localeCompare(b.outletName));
}

export async function rankRegions(db: Db, f: AnalyticsQuery): Promise<RegionRankDto[]> {
  const { from, to } = checkRange(f.from, f.to);
  const filter = { ...f, from, to, regionId: undefined };
  const sold = await db
    .select({ regionId: outlets.regionId, units: unitsSql, transactions: salesCountSql })
    .from(sales)
    .innerJoin(outlets, eq(outlets.id, sales.outletId))
    .leftJoin(saleItems, eq(saleItems.saleId, sales.id))
    .where(saleWhere(filter))
    .groupBy(outlets.regionId);
  const bas = await db
    .select({
      regionId: outlets.regionId,
      activeBas: sql<number>`count(distinct ${shifts.baId})::int`,
    })
    .from(shifts)
    .innerJoin(outlets, eq(outlets.id, shifts.outletId))
    .where(shiftWhere(filter))
    .groupBy(outlets.regionId);
  const names = new Map(
    (await db.select({ id: regions.id, name: regions.name }).from(regions)).map((r) => [
      r.id,
      r.name,
    ]),
  );
  const soldMap = new Map(sold.map((s) => [s.regionId, s]));
  const basMap = new Map(bas.map((b) => [b.regionId, b.activeBas]));
  return [...new Set([...soldMap.keys(), ...basMap.keys()])]
    .map((regionId) => ({
      regionId,
      regionName: names.get(regionId) ?? '',
      units: soldMap.get(regionId)?.units ?? 0,
      transactions: soldMap.get(regionId)?.transactions ?? 0,
      activeBas: basMap.get(regionId) ?? 0,
    }))
    .sort((a, b) => b.units - a.units || a.regionName.localeCompare(b.regionName));
}

export async function rankProducts(
  db: Db,
  f: AnalyticsQuery & { limit: number; forOutletId?: string | undefined },
): Promise<ProductRankDto[]> {
  const { from, to } = checkRange(f.from, f.to);
  const filter = { ...f, from, to, outletId: f.forOutletId ?? f.outletId };
  const rows = await db
    .select({
      productId: saleItems.productId,
      productName: products.name,
      range: products.range,
      units: sql<number>`sum(${saleItems.qty})::int`,
    })
    .from(sales)
    .innerJoin(outlets, eq(outlets.id, sales.outletId))
    .innerJoin(saleItems, eq(saleItems.saleId, sales.id))
    .innerJoin(products, eq(products.id, saleItems.productId))
    .where(saleWhere(filter))
    .groupBy(saleItems.productId, products.name, products.range)
    .orderBy(desc(sql`sum(${saleItems.qty})`), products.name)
    .limit(f.limit);
  return rows;
}

/** Units per active work day for every month in the range (the "rata-rata per hari" chart). */
export async function monthlyAverage(db: Db, f: AnalyticsQuery): Promise<MonthlyAverageDto[]> {
  const { from, to } = checkRange(f.from, f.to);
  const filter = { ...f, from, to };
  const month = sql<string>`to_char(${sales.businessDate}, 'YYYY-MM')`;
  const shiftMonth = sql<string>`to_char(${shifts.businessDate}, 'YYYY-MM')`;
  const sold = await db
    .select({ month, units: unitsSql })
    .from(sales)
    .innerJoin(outlets, eq(outlets.id, sales.outletId))
    .innerJoin(saleItems, eq(saleItems.saleId, sales.id))
    .where(saleWhere(filter))
    .groupBy(month);
  const days = await db
    .select({ month: shiftMonth, activeDays: count() })
    .from(shifts)
    .innerJoin(outlets, eq(outlets.id, shifts.outletId))
    .where(shiftWhere(filter))
    .groupBy(shiftMonth);
  const soldMap = new Map(sold.map((s) => [s.month, s.units]));
  const dayMap = new Map(days.map((d) => [d.month, d.activeDays]));
  return [...new Set(eachDay(from, to).map((d) => monthOfDate(d)))].map((m) => {
    const units = soldMap.get(m) ?? 0;
    const activeDays = dayMap.get(m) ?? 0;
    return { month: m, units, activeDays, unitsPerActiveDay: ratio(units, activeDays) };
  });
}

/** Quantity over time, by day, week (Monday start) or month, with empty buckets filled in. */
export async function trend(
  db: Db,
  f: AnalyticsQuery & { grain: 'day' | 'week' | 'month' },
): Promise<TrendPointDto[]> {
  const { from, to } = checkRange(f.from, f.to);
  const filter = { ...f, from, to };
  const bucket = sql<string>`to_char(date_trunc(${sql.raw(`'${f.grain}'`)}, ${sales.businessDate}::timestamp), 'YYYY-MM-DD')`;
  const rows = await db
    .select({ bucket, units: unitsSql, transactions: salesCountSql })
    .from(sales)
    .innerJoin(outlets, eq(outlets.id, sales.outletId))
    .leftJoin(saleItems, eq(saleItems.saleId, sales.id))
    .where(saleWhere(filter))
    .groupBy(bucket);
  const map = new Map(rows.map((r) => [r.bucket, r]));

  const keys: BusinessDate[] = [];
  if (f.grain === 'day') keys.push(...eachDay(from, to));
  else if (f.grain === 'week') {
    for (let d = weekStartOf(from); d <= to; d = addDays(d, 7)) keys.push(d);
  } else {
    const seen = new Set<string>();
    for (const d of eachDay(from, to)) {
      const first = `${monthOfDate(d)}-01` as BusinessDate;
      if (!seen.has(first)) {
        seen.add(first);
        keys.push(first);
      }
    }
  }
  return keys.map((key) => ({
    bucket: key,
    units: map.get(key)?.units ?? 0,
    transactions: map.get(key)?.transactions ?? 0,
  }));
}

/** Today at a glance: who opened, how much was sold, and the latest sales. */
export async function live(db: Db, now: Date): Promise<LiveDto> {
  const businessDate = businessDateOf(now);
  const rows = await db
    .select({
      shiftId: shifts.id,
      baId: shifts.baId,
      baName: users.fullName,
      outletName: outlets.name,
      status: shifts.status,
      openedAt: shifts.openedAt,
      units: sql<number>`coalesce(sum(${saleItems.qty}) filter (where ${sales.voidedAt} is null), 0)::int`,
      transactions: sql<number>`count(distinct ${sales.id}) filter (where ${sales.voidedAt} is null)::int`,
    })
    .from(shifts)
    .innerJoin(users, eq(users.id, shifts.baId))
    .innerJoin(outlets, eq(outlets.id, shifts.outletId))
    .leftJoin(sales, eq(sales.shiftId, shifts.id))
    .leftJoin(saleItems, eq(saleItems.saleId, sales.id))
    .where(eq(shifts.businessDate, businessDate))
    .groupBy(shifts.id, users.fullName, outlets.name)
    .orderBy(users.fullName);

  const latest = await db
    .select({
      saleId: sales.id,
      at: sales.serverTime,
      baName: users.fullName,
      outletName: outlets.name,
    })
    .from(sales)
    .innerJoin(users, eq(users.id, sales.baId))
    .innerJoin(outlets, eq(outlets.id, sales.outletId))
    .where(and(eq(sales.businessDate, businessDate), isNull(sales.voidedAt)))
    .orderBy(desc(sales.serverTime))
    .limit(15);
  const lines = latest.length
    ? await db
        .select({ saleId: saleItems.saleId, qty: saleItems.qty, name: products.name })
        .from(saleItems)
        .innerJoin(products, eq(products.id, saleItems.productId))
        .where(
          sql`${saleItems.saleId} in (${sql.join(
            latest.map((l) => sql`${l.saleId}`),
            sql`, `,
          )})`,
        )
    : [];
  const [flags] = await db
    .select({ n: count() })
    .from(anomalyFlags)
    .where(and(eq(anomalyFlags.status, 'BARU'), ne(anomalyFlags.kind, 'BA_OUTLIER')));
  const [outlier] = await db
    .select({ n: count() })
    .from(anomalyFlags)
    .where(and(eq(anomalyFlags.status, 'BARU'), eq(anomalyFlags.kind, 'BA_OUTLIER')));

  return {
    businessDate,
    totalUnits: rows.reduce((s, r) => s + r.units, 0),
    totalTransactions: rows.reduce((s, r) => s + r.transactions, 0),
    shifts: rows.map((r) => ({
      ...r,
      status: r.status as 'OPEN' | 'CLOSED',
      openedAt: r.openedAt.toISOString(),
    })),
    recent: latest.map((l) => {
      const own = lines.filter((x) => x.saleId === l.saleId);
      const shown = own.slice(0, 3).map((x) => `${x.qty}x ${x.name}`);
      if (own.length > 3) shown.push(`+${own.length - 3}`);
      return {
        saleId: l.saleId,
        at: l.at.toISOString(),
        baName: l.baName,
        outletName: l.outletName,
        units: own.reduce((s, x) => s + x.qty, 0),
        summary: shown.join(', '),
      };
    }),
    newAnomalies: (flags?.n ?? 0) + (outlier?.n ?? 0),
  };
}
