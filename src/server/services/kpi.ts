import { and, asc, eq, gte, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { type BusinessDate, businessDateOf, eachDay, parseBusinessDate } from '@/domain/dates';
import type { KpiMetric, KpiPeriod, TargetScope } from '@/domain/enums';
import { AppError } from '@/domain/errors';
import {
  type EvalResult,
  evaluateBa,
  type Facts,
  type KpiVersion,
  type TargetVersion,
  type Thresholds,
  validOn,
  windowFor,
} from '@/domain/kpi';
import type {
  AttainmentDto,
  EvalGroupDto,
  KpiDto,
  PerformanceDto,
  TargetDto,
} from '@/lib/api-schemas-kpi';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db, Tx } from '../db/client';
import { PG_EXCLUSION_VIOLATION, pgCode } from '../db/errors';
import { newId } from '../db/ids';
import { priceOnSaleDay } from '../db/price';
import {
  baRegions,
  kpiDefinitions,
  nonWorkingDays,
  outlets,
  products,
  regions,
  saleItems,
  sales,
  shifts,
  targets,
  users,
} from '../db/schema';
import { getSettings } from './settings';

// ---- mapping ----------------------------------------------------------------------------------

const day = (value: string | null): BusinessDate | null =>
  value === null ? null : (value as BusinessDate);

export function toKpiVersion(row: typeof kpiDefinitions.$inferSelect): KpiVersion {
  return {
    id: row.id,
    seriesId: row.seriesId,
    name: row.name,
    metric: row.metric as KpiMetric,
    period: row.period as KpiPeriod,
    productId: row.productId,
    productRange: row.productRange,
    validFrom: row.validFrom as BusinessDate,
    validTo: day(row.validTo),
  };
}

export function toTargetVersion(row: typeof targets.$inferSelect): TargetVersion {
  return {
    id: row.id,
    seriesId: row.seriesId,
    scope: row.scope as TargetScope,
    baId: row.baId,
    outletId: row.outletId,
    value: row.value,
    weight: row.weight,
    capPct: row.capPct,
    proportional: row.proportional,
    rangeStart: day(row.rangeStart),
    rangeEnd: day(row.rangeEnd),
    validFrom: row.validFrom as BusinessDate,
    validTo: day(row.validTo),
  };
}

async function targetDtos(
  db: Db | Tx,
  rows: Array<typeof targets.$inferSelect>,
): Promise<TargetDto[]> {
  if (rows.length === 0) return [];
  const baIds = [...new Set(rows.flatMap((r) => (r.baId ? [r.baId] : [])))];
  const outletIds = [...new Set(rows.flatMap((r) => (r.outletId ? [r.outletId] : [])))];
  const baNames = new Map(
    baIds.length
      ? (
          await db
            .select({ id: users.id, name: users.fullName })
            .from(users)
            .where(inArray(users.id, baIds))
        ).map((u) => [u.id, u.name])
      : [],
  );
  const outletNames = new Map(
    outletIds.length
      ? (
          await db
            .select({ id: outlets.id, name: outlets.name })
            .from(outlets)
            .where(inArray(outlets.id, outletIds))
        ).map((o) => [o.id, o.name])
      : [],
  );
  return rows.map((r) => ({
    id: r.id,
    seriesId: r.seriesId,
    scope: r.scope as TargetScope,
    baId: r.baId,
    baName: r.baId ? (baNames.get(r.baId) ?? null) : null,
    outletId: r.outletId,
    outletName: r.outletId ? (outletNames.get(r.outletId) ?? null) : null,
    value: r.value,
    weight: r.weight,
    capPct: r.capPct,
    proportional: r.proportional,
    rangeStart: r.rangeStart,
    rangeEnd: r.rangeEnd,
    validFrom: r.validFrom,
    validTo: r.validTo,
  }));
}

// ---- loading facts for the engine --------------------------------------------------------------

export async function loadVersions(
  db: Db | Tx,
): Promise<{ kpis: KpiVersion[]; targets: TargetVersion[] }> {
  const [kpiRows, targetRows] = await Promise.all([
    db.select().from(kpiDefinitions),
    db.select().from(targets),
  ]);
  return { kpis: kpiRows.map(toKpiVersion), targets: targetRows.map(toTargetVersion) };
}

/** Day level facts between two dates (inclusive), for the given DA or all of them. */
export async function loadFacts(
  db: Db | Tx,
  from: BusinessDate,
  to: BusinessDate,
  baIds?: string[],
): Promise<Facts> {
  const baSales = baIds ? inArray(sales.baId, baIds) : undefined;
  const range = and(
    gte(sales.businessDate, from),
    lte(sales.businessDate, to),
    isNull(sales.voidedAt),
    baSales,
  );

  const [unitRows, countRows, shiftRows, offRows] = await Promise.all([
    db
      .select({
        date: sales.businessDate,
        baId: sales.baId,
        outletId: sales.outletId,
        productId: saleItems.productId,
        productRange: products.range,
        qty: sql<number>`sum(${saleItems.qty})::int`,
        value: sql<number>`coalesce(sum(${saleItems.qty} * ${priceOnSaleDay}), 0)::float8`,
      })
      .from(sales)
      .innerJoin(saleItems, eq(saleItems.saleId, sales.id))
      .innerJoin(products, eq(products.id, saleItems.productId))
      .where(range)
      .groupBy(sales.businessDate, sales.baId, sales.outletId, saleItems.productId, products.range),
    db
      .select({
        date: sales.businessDate,
        baId: sales.baId,
        outletId: sales.outletId,
        transactions: sql<number>`count(*)::int`,
      })
      .from(sales)
      .where(range)
      .groupBy(sales.businessDate, sales.baId, sales.outletId),
    db
      .select({ date: shifts.businessDate, baId: shifts.baId, outletId: shifts.outletId })
      .from(shifts)
      .where(
        and(
          gte(shifts.businessDate, from),
          lte(shifts.businessDate, to),
          baIds ? inArray(shifts.baId, baIds) : undefined,
        ),
      ),
    db
      .select({ date: nonWorkingDays.businessDate, baId: nonWorkingDays.baId })
      .from(nonWorkingDays)
      .where(
        and(
          gte(nonWorkingDays.businessDate, from),
          lte(nonWorkingDays.businessDate, to),
          baIds ? inArray(nonWorkingDays.baId, baIds) : undefined,
        ),
      ),
  ]);
  const asDay = <T extends { date: string }>(r: T) => ({ ...r, date: r.date as BusinessDate });
  return {
    units: unitRows.map(asDay),
    transactions: countRows.map(asDay),
    shifts: shiftRows.map(asDay),
    nonWorking: offRows.map(asDay),
  };
}

// ---- evaluation --------------------------------------------------------------------------------

function toGroupDto(result: EvalResult, outletNames: Map<string, string>): EvalGroupDto {
  return {
    period: result.period,
    score: result.score,
    scoreStatus: result.scoreStatus,
    items: result.items.map((i) => ({
      seriesId: i.seriesId,
      kpiName: i.kpiName,
      metric: i.metric,
      period: i.period,
      scope: i.scope,
      outletId: i.outletId,
      outletName: i.outletId ? (outletNames.get(i.outletId) ?? null) : null,
      windowStart: i.window.start,
      windowEnd: i.window.end,
      actual: i.actual,
      baseTarget: i.baseTarget,
      target: i.target,
      pct: i.attainment === null ? null : i.attainment * 100,
      weight: i.weight,
      capPct: i.capPct,
      nonWorkingDays: i.nonWorkingDays,
      status: i.status,
    })),
  };
}

async function thresholdsOf(db: Db | Tx): Promise<Thresholds> {
  const s = await getSettings(db);
  return { redBelow: s.status_red_below, greenFrom: s.status_green_from };
}

async function outletNameMap(db: Db | Tx): Promise<Map<string, string>> {
  return new Map(
    (await db.select({ id: outlets.id, name: outlets.name }).from(outlets)).map((o) => [
      o.id,
      o.name,
    ]),
  );
}

const minDate = (dates: BusinessDate[]): BusinessDate =>
  dates.reduce((min, d) => (d < min ? d : min));
const maxDate = (dates: BusinessDate[]): BusinessDate =>
  dates.reduce((max, d) => (d > max ? d : max));

/** The DA's own cards: today, this week, this month and any special range running today. */
export async function performanceFor(db: Db, baId: string, now: Date): Promise<PerformanceDto> {
  const today = businessDateOf(now);
  const thresholds = await thresholdsOf(db);
  const { kpis, targets: allTargets } = await loadVersions(db);

  const week = windowFor('WEEKLY', today);
  const month = windowFor('MONTHLY', today);
  const rangeWindows = allTargets.flatMap((t) =>
    t.rangeStart && t.rangeEnd && t.rangeStart <= today && today <= t.rangeEnd
      ? [{ start: t.rangeStart, end: t.rangeEnd }]
      : [],
  );
  const from = minDate([week.start, month.start, ...rangeWindows.map((w) => w.start)]);
  const to = maxDate([week.end, month.end, ...rangeWindows.map((w) => w.end)]);
  const facts = await loadFacts(db, from, to, [baId]);
  const outletNames = await outletNameMap(db);

  const group = (period: KpiPeriod) =>
    toGroupDto(
      evaluateBa({
        baId,
        today,
        period,
        anchor: today,
        kpis,
        targets: allTargets,
        facts,
        thresholds,
      }),
      outletNames,
    );
  return {
    businessDate: today,
    daily: group('DAILY'),
    weekly: group('WEEKLY'),
    monthly: group('MONTHLY'),
    ranges: group('RANGE'),
    thresholds,
  };
}

/** Attainment of every (matching) DA for one period type, for the dashboard table. */
export async function attainmentFor(
  db: Db,
  query: {
    period: KpiPeriod;
    date: BusinessDate;
    rangeEnd?: BusinessDate | undefined;
    regionId?: string | undefined;
    baId?: string | undefined;
  },
  now: Date,
): Promise<AttainmentDto> {
  const today = businessDateOf(now);
  const thresholds = await thresholdsOf(db);
  const { kpis, targets: allTargets } = await loadVersions(db);

  const filter =
    query.period === 'RANGE'
      ? {
          start: query.date,
          end: query.rangeEnd && query.rangeEnd >= query.date ? query.rangeEnd : query.date,
        }
      : windowFor(query.period, query.date);
  const rangeWindows = allTargets.flatMap((t) =>
    t.rangeStart &&
    t.rangeEnd &&
    query.period === 'RANGE' &&
    t.rangeStart <= filter.end &&
    filter.start <= t.rangeEnd
      ? [{ start: t.rangeStart, end: t.rangeEnd }]
      : [],
  );
  const from = minDate([filter.start, ...rangeWindows.map((w) => w.start)]);
  const to = maxDate([filter.end, ...rangeWindows.map((w) => w.end)]);

  const baRows = await db
    .select({ id: users.id, name: users.fullName, regionName: regions.name })
    .from(users)
    .leftJoin(baRegions, eq(baRegions.baId, users.id))
    .leftJoin(regions, eq(regions.id, baRegions.regionId))
    .where(
      and(
        eq(users.role, 'BA'),
        eq(users.isActive, true),
        query.regionId ? eq(baRegions.regionId, query.regionId) : undefined,
        query.baId ? eq(users.id, query.baId) : undefined,
      ),
    )
    .orderBy(asc(users.fullName));
  const facts = await loadFacts(
    db,
    from,
    to,
    baRows.map((b) => b.id),
  );
  const outletNames = await outletNameMap(db);

  return {
    period: query.period,
    date: query.date,
    thresholds,
    rows: baRows.map((ba) => ({
      baId: ba.id,
      baName: ba.name,
      regionName: ba.regionName,
      group: toGroupDto(
        evaluateBa({
          baId: ba.id,
          today,
          period: query.period,
          anchor: query.date,
          rangeFilter: filter,
          kpis,
          targets: allTargets,
          facts,
          thresholds,
        }),
        outletNames,
      ),
    })),
  };
}

// ---- KPI definitions ----------------------------------------------------------------------------

type KpiRow = typeof kpiDefinitions.$inferSelect;
type TargetRow = typeof targets.$inferSelect;

function problem(path: string, message: string): never {
  throw new AppError('VALIDATION_FAILED', { fields: [{ path, message }] });
}

function checkFilter(
  metric: KpiMetric,
  productId: string | null,
  productRange: string | null,
): void {
  if (metric === 'unit_terjual_per_sku') {
    if ((productId === null) === (productRange === null)) problem('productId', 'product_or_range');
  } else if (productId !== null || productRange !== null) {
    problem('productId', 'filter_not_allowed');
  }
}

async function assertProduct(tx: Db | Tx, productId: string | null): Promise<void> {
  if (productId === null) return;
  const [row] = await tx
    .select({ id: products.id })
    .from(products)
    .where(eq(products.id, productId));
  if (!row) problem('productId', 'unknown');
}

const kpiAudit = (row: KpiRow) => ({
  name: row.name,
  metric: row.metric,
  period: row.period,
  productId: row.productId,
  productRange: row.productRange,
  validFrom: row.validFrom,
  validTo: row.validTo,
});

export async function createKpi(
  db: Db,
  context: RequestContext,
  input: {
    name: string;
    metric: KpiMetric;
    period: KpiPeriod;
    productId?: string | null | undefined;
    productRange?: string | null | undefined;
    validFrom?: string | undefined;
  },
  now: Date,
  extra: { isDummy?: boolean } = {},
): Promise<KpiDto> {
  const productId = input.metric === 'unit_terjual_per_sku' ? (input.productId ?? null) : null;
  const productRange =
    input.metric === 'unit_terjual_per_sku' ? (input.productRange ?? null) : null;
  checkFilter(input.metric, productId, productRange);
  // A date range KPI describes a campaign that may be set up after it started, so by default it
  // is valid for any date; the range of its targets is what limits it.
  const validFrom = input.validFrom
    ? parseBusinessDate(input.validFrom)
    : input.period === 'RANGE'
      ? ('2000-01-01' as BusinessDate)
      : businessDateOf(now);
  const seriesId = newId();
  await db.transaction(async (tx) => {
    await assertProduct(tx, productId);
    const [row] = await tx
      .insert(kpiDefinitions)
      .values({
        id: newId(),
        seriesId,
        name: input.name,
        metric: input.metric,
        period: input.period,
        productId,
        productRange,
        validFrom,
        createdBy: context.actorUserId as string,
        isDummy: extra.isDummy ?? false,
      })
      .returning();
    if (!row) throw new Error('insert returned no row');
    await writeAudit(tx, context, {
      action: 'kpi.created',
      entityType: 'kpi',
      entityId: seriesId,
      after: kpiAudit(row),
    });
  });
  return getKpi(db, seriesId, now);
}

/** The version that is open ended (the current line of the series), locked for change. */
async function lockOpenKpi(tx: Tx, seriesId: string): Promise<KpiRow> {
  const [row] = await tx
    .select()
    .from(kpiDefinitions)
    .where(and(eq(kpiDefinitions.seriesId, seriesId), isNull(kpiDefinitions.validTo)))
    .for('update');
  if (!row) throw new AppError('NOT_FOUND');
  return row;
}

/**
 * Where a change starts. The default is today. A date in the past is a retroactive correction: it
 * must be asked for explicitly, needs a reason, and can reach back no further than the start of the
 * version being changed, so periods that ended before that never move.
 */
function effectiveDate(
  input: {
    effectiveFrom?: string | undefined;
    retroactive?: boolean | undefined;
    reason?: string | undefined;
  },
  openFrom: string,
  now: Date,
): BusinessDate {
  const today = businessDateOf(now);
  const date = input.effectiveFrom ? parseBusinessDate(input.effectiveFrom) : today;
  if (date < today) {
    if (!input.retroactive) problem('effectiveFrom', 'past_needs_retroactive');
    if (!input.reason) problem('reason', 'required');
  }
  if (date < openFrom) problem('effectiveFrom', 'before_current_version');
  return date;
}

export async function patchKpi(
  db: Db,
  context: RequestContext,
  seriesId: string,
  patch: {
    name?: string | undefined;
    metric?: KpiMetric | undefined;
    period?: KpiPeriod | undefined;
    productId?: string | null | undefined;
    productRange?: string | null | undefined;
    effectiveFrom?: string | undefined;
    retroactive?: boolean | undefined;
    reason?: string | undefined;
  },
  now: Date,
): Promise<KpiDto> {
  await db.transaction(async (tx) => {
    const open = await lockOpenKpi(tx, seriesId);
    const from = effectiveDate(patch, open.validFrom, now);
    const metric = patch.metric ?? (open.metric as KpiMetric);
    const period = patch.period ?? (open.period as KpiPeriod);
    if ((period === 'RANGE') !== (open.period === 'RANGE'))
      problem('period', 'range_change_not_allowed');
    const perSku = metric === 'unit_terjual_per_sku';
    const productId = perSku
      ? patch.productId !== undefined
        ? patch.productId
        : open.productId
      : null;
    const productRange = perSku
      ? patch.productRange !== undefined
        ? patch.productRange
        : open.productRange
      : null;
    // Giving one filter replaces the other, so a person can switch from a product to a range.
    const resolved = {
      productId: patch.productRange && patch.productId === undefined ? null : productId,
      productRange: patch.productId && patch.productRange === undefined ? null : productRange,
    };
    checkFilter(metric, resolved.productId, resolved.productRange);
    await assertProduct(tx, resolved.productId);

    const next = {
      name: patch.name ?? open.name,
      metric,
      period,
      productId: resolved.productId,
      productRange: resolved.productRange,
    };
    const unchanged =
      next.name === open.name &&
      next.metric === open.metric &&
      next.period === open.period &&
      next.productId === open.productId &&
      next.productRange === open.productRange;
    if (unchanged) return;

    if (from === open.validFrom) {
      await tx.update(kpiDefinitions).set(next).where(eq(kpiDefinitions.id, open.id));
    } else {
      await tx.update(kpiDefinitions).set({ validTo: from }).where(eq(kpiDefinitions.id, open.id));
      await tx.insert(kpiDefinitions).values({
        id: newId(),
        seriesId,
        ...next,
        validFrom: from,
        createdBy: context.actorUserId as string,
        isDummy: open.isDummy,
      });
    }
    await writeAudit(tx, context, {
      action: from < businessDateOf(now) ? 'kpi.updated_retroactive' : 'kpi.updated',
      entityType: 'kpi',
      entityId: seriesId,
      before: kpiAudit(open),
      after: { ...next, effectiveFrom: from },
      reason: patch.reason ?? null,
    });
  });
  return getKpi(db, seriesId, now);
}

/** Switches a KPI off from a date on (default today). Its targets stop the same day; history stays. */
export async function deactivateKpi(
  db: Db,
  context: RequestContext,
  seriesId: string,
  input: { effectiveFrom?: string | undefined; reason?: string | undefined },
  now: Date,
): Promise<void> {
  await db.transaction(async (tx) => {
    const open = await lockOpenKpi(tx, seriesId);
    const from = effectiveDate(
      { ...input, retroactive: input.effectiveFrom !== undefined },
      open.validFrom,
      now,
    );
    await tx.update(kpiDefinitions).set({ validTo: from }).where(eq(kpiDefinitions.id, open.id));
    await tx
      .update(targets)
      .set({ validTo: sql`greatest(${targets.validFrom}, ${from}::date)` })
      .where(
        and(
          eq(targets.seriesId, seriesId),
          or(isNull(targets.validTo), sql`${targets.validTo} > ${from}::date`),
        ),
      );
    await writeAudit(tx, context, {
      action: 'kpi.deactivated',
      entityType: 'kpi',
      entityId: seriesId,
      before: kpiAudit(open),
      after: { validTo: from },
      reason: input.reason ?? null,
    });
  });
}

async function seriesVersions(db: Db | Tx, seriesId?: string): Promise<KpiRow[]> {
  return db
    .select()
    .from(kpiDefinitions)
    .where(seriesId ? eq(kpiDefinitions.seriesId, seriesId) : undefined)
    .orderBy(asc(kpiDefinitions.validFrom));
}

async function toKpiDtos(
  db: Db | Tx,
  rows: KpiRow[],
  targetRows: TargetRow[],
  today: BusinessDate,
  includeInactive: boolean,
): Promise<KpiDto[]> {
  const productNames = new Map(
    (await db.select({ id: products.id, name: products.name }).from(products)).map((p) => [
      p.id,
      p.name,
    ]),
  );
  const bySeries = new Map<string, KpiRow[]>();
  for (const row of rows) bySeries.set(row.seriesId, [...(bySeries.get(row.seriesId) ?? []), row]);

  const result: Array<{ dto: Omit<KpiDto, 'targets'>; seriesId: string }> = [];
  for (const [seriesId, versions] of bySeries) {
    const asKpi = versions.map(toKpiVersion);
    const live = asKpi.find((v) => validOn(v, today));
    const upcoming = asKpi.find((v) => v.validFrom > today);
    const isActive = live !== undefined || upcoming !== undefined;
    if (!isActive && !includeInactive) continue;
    const shown = versions.find(
      (v) => v.id === (live ?? upcoming ?? asKpi[asKpi.length - 1])?.id,
    ) as KpiRow;
    result.push({
      seriesId,
      dto: {
        seriesId,
        id: shown.id,
        name: shown.name,
        metric: shown.metric as KpiMetric,
        period: shown.period as KpiPeriod,
        productId: shown.productId,
        productName: shown.productId ? (productNames.get(shown.productId) ?? null) : null,
        productRange: shown.productRange,
        validFrom: shown.validFrom,
        validTo: shown.validTo,
        isActive,
      },
    });
  }
  const current = targetRows.filter(
    (t) =>
      t.validTo === null || t.validTo > today || result.every((r) => r.seriesId !== t.seriesId),
  );
  const withNames = await targetDtos(db, current);
  return result
    .map(({ seriesId, dto }) => ({
      ...dto,
      targets: withNames.filter(
        (t) =>
          t.seriesId === seriesId &&
          (dto.isActive ? t.validTo === null || t.validTo > today : true),
      ),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function listKpis(db: Db, includeInactive: boolean, now: Date): Promise<KpiDto[]> {
  const today = businessDateOf(now);
  const [rows, targetRows] = await Promise.all([seriesVersions(db), db.select().from(targets)]);
  return toKpiDtos(db, rows, targetRows, today, includeInactive);
}

export async function getKpi(db: Db | Tx, seriesId: string, now: Date): Promise<KpiDto> {
  const today = businessDateOf(now);
  const rows = await seriesVersions(db, seriesId);
  if (rows.length === 0) throw new AppError('NOT_FOUND');
  const targetRows = await db.select().from(targets).where(eq(targets.seriesId, seriesId));
  const [dto] = await toKpiDtos(db, rows, targetRows, today, true);
  if (!dto) throw new AppError('NOT_FOUND');
  return dto;
}

export async function kpiHistory(db: Db, seriesId: string) {
  const rows = await seriesVersions(db, seriesId);
  if (rows.length === 0) throw new AppError('NOT_FOUND');
  const productNames = new Map(
    (await db.select({ id: products.id, name: products.name }).from(products)).map((p) => [
      p.id,
      p.name,
    ]),
  );
  const targetRows = await db
    .select()
    .from(targets)
    .where(eq(targets.seriesId, seriesId))
    .orderBy(asc(targets.validFrom));
  return {
    versions: rows.map((r) => ({
      id: r.id,
      name: r.name,
      metric: r.metric as KpiMetric,
      period: r.period as KpiPeriod,
      productName: r.productId ? (productNames.get(r.productId) ?? null) : null,
      productRange: r.productRange,
      validFrom: r.validFrom,
      validTo: r.validTo,
    })),
    targets: await targetDtos(db, targetRows),
  };
}

// ---- targets ------------------------------------------------------------------------------------

const targetAudit = (t: TargetRow) => ({
  seriesId: t.seriesId,
  scope: t.scope,
  baId: t.baId,
  outletId: t.outletId,
  value: t.value,
  weight: t.weight,
  capPct: t.capPct,
  proportional: t.proportional,
  rangeStart: t.rangeStart,
  rangeEnd: t.rangeEnd,
  validFrom: t.validFrom,
  validTo: t.validTo,
});

/** A count target above a million is a typing mistake; only a rupiah target may be larger. */
function assertTargetSize(metric: KpiMetric, value: number): void {
  if (metric !== 'nominal_transaksi' && value > 1_000_000) problem('value', 'too_large');
}

/** Creates one target per destination: every DA, every outlet, or every pair (bulk action). */
export async function createTargets(
  db: Db,
  context: RequestContext,
  input: {
    seriesId: string;
    scope: TargetScope;
    baIds: string[];
    outletIds: string[];
    value: number;
    weight: number;
    capPct: number;
    proportional: boolean;
    rangeStart?: string | null | undefined;
    rangeEnd?: string | null | undefined;
    validFrom?: string | undefined;
  },
  now: Date,
  extra: { isDummy?: boolean } = {},
) {
  const today = businessDateOf(now);
  // A target for a date range that has already begun applies from the start of that range.
  const validFrom = input.validFrom
    ? parseBusinessDate(input.validFrom)
    : input.rangeStart && input.rangeStart < today
      ? parseBusinessDate(input.rangeStart)
      : today;
  const destinations: Array<{ baId: string | null; outletId: string | null }> = [];
  switch (input.scope) {
    case 'ALL':
      destinations.push({ baId: null, outletId: null });
      break;
    case 'BA':
      if (input.baIds.length === 0) problem('baIds', 'required');
      destinations.push(...input.baIds.map((baId) => ({ baId, outletId: null })));
      break;
    case 'OUTLET':
      if (input.outletIds.length === 0) problem('outletIds', 'required');
      destinations.push(...input.outletIds.map((outletId) => ({ baId: null, outletId })));
      break;
    case 'BA_OUTLET':
      if (input.baIds.length === 0) problem('baIds', 'required');
      if (input.outletIds.length === 0) problem('outletIds', 'required');
      for (const baId of input.baIds)
        for (const outletId of input.outletIds) destinations.push({ baId, outletId });
      break;
  }
  if (destinations.length > 200) problem('baIds', 'too_many');

  const created: TargetRow[] = [];
  const skipped: Array<{ baId: string | null; outletId: string | null }> = [];
  await db.transaction(async (tx) => {
    const kpi = (await seriesVersions(tx, input.seriesId)).at(-1);
    if (!kpi) throw new AppError('NOT_FOUND');
    assertTargetSize(kpi.metric as KpiMetric, input.value);
    const isRange = kpi.period === 'RANGE';
    if (isRange && (!input.rangeStart || !input.rangeEnd || input.rangeEnd < input.rangeStart)) {
      problem('rangeStart', 'range_required');
    }
    if (!isRange && (input.rangeStart || input.rangeEnd))
      problem('rangeStart', 'range_not_allowed');

    const baIds = [...new Set(destinations.flatMap((d) => (d.baId ? [d.baId] : [])))];
    if (baIds.length > 0) {
      const found = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(inArray(users.id, baIds), eq(users.role, 'BA')));
      if (found.length !== baIds.length) problem('baIds', 'unknown_or_not_a_ba');
    }
    const outletIds = [...new Set(destinations.flatMap((d) => (d.outletId ? [d.outletId] : [])))];
    if (outletIds.length > 0) {
      const found = await tx
        .select({ id: outlets.id })
        .from(outlets)
        .where(inArray(outlets.id, outletIds));
      if (found.length !== outletIds.length) problem('outletIds', 'unknown');
    }

    for (const destination of destinations) {
      try {
        // a savepoint: one destination that already has a target must not abort the others
        const row = await tx.transaction(async (inner) => {
          const [inserted] = await inner
            .insert(targets)
            .values({
              id: newId(),
              seriesId: input.seriesId,
              scope: input.scope,
              baId: destination.baId,
              outletId: destination.outletId,
              value: input.value,
              weight: input.weight,
              capPct: input.capPct,
              proportional: input.proportional,
              rangeStart: isRange ? (input.rangeStart ?? null) : null,
              rangeEnd: isRange ? (input.rangeEnd ?? null) : null,
              validFrom,
              createdBy: context.actorUserId as string,
              isDummy: extra.isDummy ?? false,
            })
            .returning();
          return inserted;
        });
        if (row) created.push(row);
      } catch (error) {
        if (pgCode(error) !== PG_EXCLUSION_VIOLATION) throw error;
        skipped.push(destination);
      }
    }
    for (const row of created) {
      await writeAudit(tx, context, {
        action: 'target.created',
        entityType: 'target',
        entityId: row.id,
        after: targetAudit(row),
      });
    }
  });
  return { created: await targetDtos(db, created), skipped };
}

async function lockOpenTarget(tx: Tx, id: string): Promise<TargetRow> {
  const [row] = await tx.select().from(targets).where(eq(targets.id, id)).for('update');
  if (!row) throw new AppError('NOT_FOUND');
  if (row.validTo !== null) throw new AppError('CONFLICT', { field: 'not_current' });
  return row;
}

export async function patchTarget(
  db: Db,
  context: RequestContext,
  id: string,
  patch: {
    value?: number | undefined;
    weight?: number | undefined;
    capPct?: number | undefined;
    proportional?: boolean | undefined;
    rangeEnd?: string | undefined;
    effectiveFrom?: string | undefined;
    retroactive?: boolean | undefined;
    reason?: string | undefined;
  },
  now: Date,
): Promise<TargetDto> {
  const resultId = await db.transaction(async (tx) => {
    const open = await lockOpenTarget(tx, id);
    const from = effectiveDate(patch, open.validFrom, now);
    if (patch.value !== undefined) {
      const kpi = (await seriesVersions(tx, open.seriesId)).at(-1);
      assertTargetSize(kpi?.metric as KpiMetric, patch.value);
    }
    if (patch.rangeEnd !== undefined && open.rangeStart === null)
      problem('rangeEnd', 'range_not_allowed');
    if (
      patch.rangeEnd !== undefined &&
      open.rangeStart !== null &&
      patch.rangeEnd < open.rangeStart
    ) {
      problem('rangeEnd', 'before_start');
    }
    const next = {
      value: patch.value ?? open.value,
      weight: patch.weight ?? open.weight,
      capPct: patch.capPct ?? open.capPct,
      proportional: patch.proportional ?? open.proportional,
      rangeEnd: patch.rangeEnd ?? open.rangeEnd,
    };
    const unchanged =
      next.value === open.value &&
      next.weight === open.weight &&
      next.capPct === open.capPct &&
      next.proportional === open.proportional &&
      next.rangeEnd === open.rangeEnd;
    if (unchanged) return open.id;

    let resultRow: TargetRow;
    if (from === open.validFrom) {
      const [updated] = await tx
        .update(targets)
        .set(next)
        .where(eq(targets.id, open.id))
        .returning();
      resultRow = updated as TargetRow;
    } else {
      await tx.update(targets).set({ validTo: from }).where(eq(targets.id, open.id));
      const [inserted] = await tx
        .insert(targets)
        .values({
          ...open,
          id: newId(),
          ...next,
          validFrom: from,
          validTo: null,
          createdBy: context.actorUserId as string,
          createdAt: undefined,
        })
        .returning();
      resultRow = inserted as TargetRow;
    }
    await writeAudit(tx, context, {
      action: from < businessDateOf(now) ? 'target.updated_retroactive' : 'target.updated',
      entityType: 'target',
      entityId: resultRow.id,
      before: targetAudit(open),
      after: { ...next, effectiveFrom: from },
      reason: patch.reason ?? null,
    });
    return resultRow.id;
  });
  const [row] = await db.select().from(targets).where(eq(targets.id, resultId));
  const [dto] = await targetDtos(db, row ? [row] : []);
  if (!dto) throw new AppError('NOT_FOUND');
  return dto;
}

export async function deactivateTarget(
  db: Db,
  context: RequestContext,
  id: string,
  input: { effectiveFrom?: string | undefined; reason?: string | undefined },
  now: Date,
): Promise<void> {
  await db.transaction(async (tx) => {
    const open = await lockOpenTarget(tx, id);
    const from = effectiveDate(
      { ...input, retroactive: input.effectiveFrom !== undefined },
      open.validFrom,
      now,
    );
    await tx.update(targets).set({ validTo: from }).where(eq(targets.id, id));
    await writeAudit(tx, context, {
      action: 'target.deactivated',
      entityType: 'target',
      entityId: id,
      before: targetAudit(open),
      after: { validTo: from },
      reason: input.reason ?? null,
    });
  });
}

// ---- non working days ---------------------------------------------------------------------------

export async function listNonWorking(
  db: Db,
  query: { from: string; to: string; baId?: string | undefined },
) {
  const rows = await db
    .select({ row: nonWorkingDays, baName: users.fullName })
    .from(nonWorkingDays)
    .innerJoin(users, eq(users.id, nonWorkingDays.baId))
    .where(
      and(
        gte(nonWorkingDays.businessDate, query.from),
        lte(nonWorkingDays.businessDate, query.to),
        query.baId ? eq(nonWorkingDays.baId, query.baId) : undefined,
      ),
    )
    .orderBy(asc(nonWorkingDays.businessDate), asc(users.fullName));
  const creators = new Map(
    (await db.select({ id: users.id, name: users.fullName }).from(users)).map((u) => [
      u.id,
      u.name,
    ]),
  );
  return rows.map(({ row, baName }) => ({
    id: row.id,
    baId: row.baId,
    baName,
    businessDate: row.businessDate,
    reason: row.reason,
    createdByName: creators.get(row.createdBy) ?? '',
    createdAt: row.createdAt.toISOString(),
  }));
}

/** A day off that starts before today needs a real reason, not two letters (R7). */
const RETROACTIVE_REASON_MIN = 5;

/**
 * Marks days off for several DA at once, or for every active DA with `allDa` ("Libur untuk semua DA",
 * for a national holiday). Days already marked are left as they are. A day off that starts before
 * today is retroactive: it needs a reason of at least five characters and the audit entry says so.
 * A day off on which the DA has a work day anyway is allowed: the work counts, the day is no longer
 * subtracted from the target (see the KPI engine), and the answer says how many days were like that.
 */
export async function markNonWorking(
  db: Db,
  context: RequestContext,
  input: { baIds: string[]; allDa?: boolean | undefined; from: string; to: string; reason: string },
  extra: { isDummy?: boolean; now?: Date } = {},
): Promise<{ created: number; existing: number; overridden: number; retroactive: boolean }> {
  const days = eachDay(parseBusinessDate(input.from), parseBusinessDate(input.to));
  if (days.length === 0) problem('to', 'before_from');
  if (days.length > 120) problem('to', 'range_too_long');
  const today = businessDateOf(extra.now ?? new Date());
  const retroactive = input.from < today;
  if (retroactive && input.reason.trim().length < RETROACTIVE_REASON_MIN) {
    problem('reason', 'retroactive_needs_reason');
  }
  return db.transaction(async (tx) => {
    const baIds = input.allDa
      ? (
          await tx
            .select({ id: users.id })
            .from(users)
            .where(and(eq(users.role, 'BA'), eq(users.isActive, true)))
        ).map((u) => u.id)
      : [...new Set(input.baIds)];
    if (baIds.length === 0) problem('baIds', 'nobody_chosen');
    const found = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(inArray(users.id, baIds), eq(users.role, 'BA')));
    if (found.length !== baIds.length) problem('baIds', 'unknown_or_not_a_ba');
    let created = 0;
    const createdDays: Array<{ baId: string; businessDate: string }> = [];
    for (const baId of baIds) {
      const inserted = await tx
        .insert(nonWorkingDays)
        .values(
          days.map((businessDate) => ({
            id: newId(),
            baId,
            businessDate,
            reason: input.reason,
            createdBy: context.actorUserId as string,
            isDummy: extra.isDummy ?? false,
          })),
        )
        .onConflictDoNothing()
        .returning({ id: nonWorkingDays.id, businessDate: nonWorkingDays.businessDate });
      created += inserted.length;
      for (const row of inserted) createdDays.push({ baId, businessDate: row.businessDate });
    }
    const existing = baIds.length * days.length - created;
    // days on which the DA has a work day anyway: allowed, the work counts
    let overridden = 0;
    if (createdDays.length > 0) {
      const worked = await tx
        .select({ baId: shifts.baId, date: shifts.businessDate })
        .from(shifts)
        .where(
          and(
            inArray(shifts.baId, baIds),
            gte(shifts.businessDate, input.from),
            lte(shifts.businessDate, input.to),
          ),
        );
      const key = (baId: string, date: string) => `${baId}:${date}`;
      const have = new Set(worked.map((w) => key(w.baId, w.date)));
      overridden = createdDays.filter((d) => have.has(key(d.baId, d.businessDate))).length;
    }
    await writeAudit(tx, context, {
      action: 'non_working_day.marked',
      entityType: 'non_working_day',
      after: {
        baIds: input.allDa ? 'all' : baIds,
        people: baIds.length,
        from: input.from,
        to: input.to,
        created,
        overridden,
        retroactive,
      },
      reason: input.reason,
    });
    return { created, existing, overridden, retroactive };
  });
}

export async function unmarkNonWorking(db: Db, context: RequestContext, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(nonWorkingDays)
      .where(eq(nonWorkingDays.id, id))
      .for('update');
    if (!row) throw new AppError('NOT_FOUND');
    await tx.delete(nonWorkingDays).where(eq(nonWorkingDays.id, id));
    await writeAudit(tx, context, {
      action: 'non_working_day.removed',
      entityType: 'non_working_day',
      entityId: id,
      before: { baId: row.baId, businessDate: row.businessDate, reason: row.reason },
    });
  });
}
