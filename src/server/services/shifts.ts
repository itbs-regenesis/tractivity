import { and, asc, desc, eq, gte, isNull, lt, lte, ne, sql } from 'drizzle-orm';
import { type BusinessDate, businessDateOf } from '@/domain/dates';
import type { StockCountKind } from '@/domain/enums';
import { AppError } from '@/domain/errors';
import { checkStockCount, resolveOccurredAt } from '@/domain/shift';
import type {
  CountLine,
  HistoryDayDto,
  ShiftDetailDto,
  ShiftDto,
  ShiftListItemDto,
  TodayDto,
} from '@/lib/api-schemas-work';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db, Tx } from '../db/client';
import { PG_UNIQUE_VIOLATION, pgCode, pgConstraint } from '../db/errors';
import { newId } from '../db/ids';
import {
  nonWorkingDays,
  outlets,
  products,
  regions,
  saleItems,
  sales,
  shifts,
  stockCounts,
  users,
} from '../db/schema';
import { getLogger } from '../logger';
import { recomputeShift } from './anomalies';
import { regionOfBa } from './org';
import { activeCatalogue } from './products';
import { getSettings } from './settings';
import type { Actor } from './users';
import { workplacesOf } from './workplaces';

type ShiftRow = typeof shifts.$inferSelect;

async function toShiftDto(db: Db | Tx, row: ShiftRow): Promise<ShiftDto> {
  const [ba] = await db.select({ name: users.fullName }).from(users).where(eq(users.id, row.baId));
  const [outlet] = await db
    .select({ name: outlets.name })
    .from(outlets)
    .where(eq(outlets.id, row.outletId));
  return {
    id: row.id,
    baId: row.baId,
    baName: ba?.name ?? '',
    outletId: row.outletId,
    outletName: outlet?.name ?? '',
    businessDate: row.businessDate,
    status: row.status as ShiftDto['status'],
    openedAt: row.openedAt.toISOString(),
    closedAt: row.closedAt ? row.closedAt.toISOString() : null,
    workShift: (row.workShift as ShiftDto['workShift']) ?? null,
  };
}

async function loadShift(db: Db | Tx, id: string): Promise<ShiftRow> {
  const [row] = await db.select().from(shifts).where(eq(shifts.id, id));
  if (!row) throw new AppError('NOT_FOUND');
  return row;
}

/** Units and customers of a shift, voided sales left out. */
async function shiftTotals(
  db: Db | Tx,
  shiftId: string,
): Promise<{ units: number; transactions: number }> {
  const [row] = await db
    .select({
      transactions: sql<number>`count(distinct ${sales.id})::int`,
      units: sql<number>`coalesce(sum(${saleItems.qty}), 0)::int`,
    })
    .from(sales)
    .leftJoin(saleItems, eq(saleItems.saleId, sales.id))
    .where(and(eq(sales.shiftId, shiftId), isNull(sales.voidedAt)));
  return { units: row?.units ?? 0, transactions: row?.transactions ?? 0 };
}

export async function getToday(db: Db, actor: Actor, now: Date): Promise<TodayDto> {
  const businessDate = businessDateOf(now);
  const settings = await getSettings(db);
  // the stores this DA may open a day at: the assigned ones, or the main region's (D167)
  const places = await workplacesOf(db, actor.id);
  const home = await regionOfBa(db, actor.id);
  const firstPlace = places.outlets[0];
  const region =
    places.outlets.length === 0
      ? null
      : (home ?? (firstPlace ? { id: firstPlace.regionId, name: firstPlace.regionName } : null));
  const regionOutlets = places.outlets.map((o) => ({
    id: o.id,
    name: o.name,
    city: o.city,
    regionName: o.regionName,
  }));
  const takenToday = new Set(
    (
      await db
        .select({ outletId: shifts.outletId })
        .from(shifts)
        .where(and(eq(shifts.businessDate, businessDate), ne(shifts.baId, actor.id)))
    ).map((r) => r.outletId),
  );
  const [last] = await db
    .select({ outletId: shifts.outletId })
    .from(shifts)
    .where(eq(shifts.baId, actor.id))
    .orderBy(desc(shifts.businessDate))
    .limit(1);

  const [todayShift] = await db
    .select()
    .from(shifts)
    .where(and(eq(shifts.baId, actor.id), eq(shifts.businessDate, businessDate)));
  const [stale] = await db
    .select()
    .from(shifts)
    .where(
      and(
        eq(shifts.baId, actor.id),
        eq(shifts.status, 'OPEN'),
        lt(shifts.businessDate, businessDate),
      ),
    )
    .orderBy(desc(shifts.businessDate))
    .limit(1);
  const [dayOff] = await db
    .select({ reason: nonWorkingDays.reason })
    .from(nonWorkingDays)
    .where(and(eq(nonWorkingDays.baId, actor.id), eq(nonWorkingDays.businessDate, businessDate)));
  const totals = todayShift ? await shiftTotals(db, todayShift.id) : { units: 0, transactions: 0 };
  const openingZero = todayShift
    ? (
        await db
          .select({ productId: stockCounts.productId })
          .from(stockCounts)
          .where(
            and(
              eq(stockCounts.shiftId, todayShift.id),
              eq(stockCounts.kind, 'BUKA'),
              eq(stockCounts.qty, 0),
            ),
          )
      ).map((r) => r.productId)
    : [];

  return {
    businessDate,
    region,
    outlets: regionOutlets.map((o) => ({ ...o, takenByOther: takenToday.has(o.id) })),
    lastOutletId: last?.outletId ?? null,
    shift: todayShift ? await toShiftDto(db, todayShift) : null,
    staleShift: stale ? await toShiftDto(db, stale) : null,
    openingZero,
    dayOff: dayOff ? { reason: dayOff.reason } : null,
    units: totals.units,
    transactions: totals.transactions,
    catalogue: await activeCatalogue(db),
    limits: {
      maxStockQty: settings.max_stock_qty,
      maxSaleItemQty: settings.max_sale_item_qty,
      cancelWindowMinutes: settings.cancel_window_minutes,
    },
  };
}

/** The last closing count at an outlet: what the next opening count starts from. */
export async function suggestOpening(
  db: Db,
  outletId: string,
): Promise<{
  counts: CountLine[];
  source: 'LAST_CLOSING' | 'NONE';
  fromDate: BusinessDate | null;
}> {
  // the last day that was closed WITH a closing count: a day a Manager closed for a DA who forgot
  // has none, and must not hand the next DA an empty starting count
  const [latest] = await db
    .select({ id: shifts.id, date: shifts.businessDate })
    .from(shifts)
    .where(
      and(
        eq(shifts.outletId, outletId),
        eq(shifts.status, 'CLOSED'),
        sql`exists (select 1 from ${stockCounts} where ${stockCounts.shiftId} = ${shifts.id} and ${stockCounts.kind} = 'TUTUP')`,
      ),
    )
    .orderBy(desc(shifts.businessDate))
    .limit(1);
  if (!latest) return { counts: [], source: 'NONE', fromDate: null };
  const rows = await db
    .select({ productId: stockCounts.productId, qty: stockCounts.qty })
    .from(stockCounts)
    .where(and(eq(stockCounts.shiftId, latest.id), eq(stockCounts.kind, 'TUTUP')));
  return { counts: rows, source: 'LAST_CLOSING', fromDate: latest.date as BusinessDate };
}

async function validateCounts(tx: Db | Tx, counts: CountLine[], maxQty: number): Promise<void> {
  const active = await tx
    .select({ id: products.id })
    .from(products)
    .where(eq(products.isActive, true));
  const issues = checkStockCount(counts, new Set(active.map((p) => p.id)), maxQty);
  if (issues.length === 0) return;
  const missing = issues.filter((i) => i.code === 'missing');
  if (missing.length > 0 && missing.length === issues.length) {
    throw new AppError('COUNT_INCOMPLETE', { missing: missing.map((i) => i.productId) });
  }
  throw new AppError('VALIDATION_FAILED', {
    fields: issues.slice(0, 10).map((i) => ({ path: `counts.${i.productId}`, message: i.code })),
  });
}

async function writeCounts(
  tx: Tx,
  shiftId: string,
  kind: StockCountKind,
  counts: CountLine[],
  now: Date,
): Promise<void> {
  await tx
    .insert(stockCounts)
    .values(
      counts.map((c) => ({ shiftId, kind, productId: c.productId, qty: c.qty, updatedAt: now })),
    )
    .onConflictDoUpdate({
      target: [stockCounts.shiftId, stockCounts.kind, stockCounts.productId],
      set: { qty: sql`excluded.qty`, updatedAt: now },
    });
}

async function readCounts(
  db: Db | Tx,
  shiftId: string,
  kind: StockCountKind,
): Promise<CountLine[]> {
  return db
    .select({ productId: stockCounts.productId, qty: stockCounts.qty })
    .from(stockCounts)
    .where(and(eq(stockCounts.shiftId, shiftId), eq(stockCounts.kind, kind)));
}

/** The anomaly check after a change must never undo the change itself. */
export async function safeRecompute(db: Db, shiftId: string, now: Date): Promise<void> {
  try {
    await recomputeShift(db, shiftId, now);
  } catch (error) {
    getLogger().error(
      { shiftId, err: error instanceof Error ? error.message : String(error) },
      'anomaly recompute failed',
    );
  }
}

export type OpenShiftInput = {
  clientUuid: string;
  outletId: string;
  workShift?: ShiftDto['workShift'] | undefined;
  clientTime?: Date | undefined;
  counts: CountLine[];
};

/**
 * Starts the DA's work day at an outlet of their region with the opening stock count. A retry of
 * the same request (same client id) returns the work day that already exists.
 */
export async function openShift(
  db: Db,
  context: RequestContext,
  actor: Actor,
  input: OpenShiftInput,
  now: Date,
): Promise<ShiftDto> {
  const settings = await getSettings(db);
  const { occurredAt } = resolveOccurredAt(input.clientTime ?? null, now);
  const businessDate = businessDateOf(occurredAt);

  const [existing] = await db
    .select()
    .from(shifts)
    .where(and(eq(shifts.baId, actor.id), eq(shifts.businessDate, businessDate)));
  if (existing) {
    if (existing.clientUuid === input.clientUuid) return toShiftDto(db, existing);
    throw new AppError('SHIFT_EXISTS');
  }

  const places = await workplacesOf(db, actor.id);
  if (places.outlets.length === 0) throw new AppError('NO_REGION');
  const [outlet] = await db.select().from(outlets).where(eq(outlets.id, input.outletId));
  if (!outlet?.isActive || !places.outlets.some((p) => p.id === outlet.id)) {
    throw new AppError('OUTLET_NOT_ALLOWED');
  }
  await validateCounts(db, input.counts, settings.max_stock_qty);

  try {
    const row = await db.transaction(async (tx) => {
      const id = newId();
      const [created] = await tx
        .insert(shifts)
        .values({
          id,
          baId: actor.id,
          outletId: outlet.id,
          businessDate,
          openedAt: occurredAt,
          status: 'OPEN',
          workShift: input.workShift ?? null,
          clientUuid: input.clientUuid,
        })
        .returning();
      if (!created) throw new Error('insert returned no row');
      await writeCounts(tx, id, 'BUKA', input.counts, now);
      await writeAudit(tx, context, {
        action: 'shift.opened',
        entityType: 'shift',
        entityId: id,
        after: {
          outletId: outlet.id,
          businessDate,
          workShift: input.workShift ?? null,
          products: input.counts.length,
        },
      });
      return created;
    });
    return toShiftDto(db, row);
  } catch (error) {
    if (pgCode(error) === PG_UNIQUE_VIOLATION) {
      // the same tap sent twice at once: whichever copy lost the race gets the shift that won
      const [again] = await db
        .select()
        .from(shifts)
        .where(and(eq(shifts.clientUuid, input.clientUuid), eq(shifts.baId, actor.id)));
      if (again) return toShiftDto(db, again);
      if ((pgConstraint(error) ?? '').includes('outlet')) throw new AppError('OUTLET_TAKEN');
      throw new AppError('SHIFT_EXISTS');
    }
    throw error;
  }
}

/** Ends the work day with the closing stock count. Closing twice with the same numbers is fine. */
export async function closeShift(
  db: Db,
  context: RequestContext,
  actor: Actor,
  input: { shiftId: string; clientTime?: Date | undefined; counts: CountLine[] },
  now: Date,
): Promise<ShiftDto> {
  const settings = await getSettings(db);
  const row = await db.transaction(async (tx) => {
    const [shift] = await tx
      .select()
      .from(shifts)
      .where(eq(shifts.id, input.shiftId))
      .for('update');
    if (!shift || shift.baId !== actor.id) throw new AppError('NOT_FOUND');
    if (shift.status === 'CLOSED') {
      const same = await readCounts(tx, shift.id, 'TUTUP');
      const sameMap = new Map(same.map((c) => [c.productId, c.qty]));
      const identical =
        same.length === input.counts.length &&
        input.counts.every((c) => sameMap.get(c.productId) === c.qty);
      if (identical) return shift;
      throw new AppError('SHIFT_CLOSED');
    }
    await validateCounts(tx, input.counts, settings.max_stock_qty);
    const { occurredAt } = resolveOccurredAt(input.clientTime ?? null, now);
    const closedAt = occurredAt.getTime() < shift.openedAt.getTime() ? shift.openedAt : occurredAt;
    await writeCounts(tx, shift.id, 'TUTUP', input.counts, now);
    const [closed] = await tx
      .update(shifts)
      .set({ status: 'CLOSED', closedAt })
      .where(eq(shifts.id, shift.id))
      .returning();
    if (!closed) throw new AppError('NOT_FOUND');
    await writeAudit(tx, context, {
      action: 'shift.closed',
      entityType: 'shift',
      entityId: shift.id,
      after: { products: input.counts.length },
    });
    return closed;
  });
  await safeRecompute(db, row.id, now);
  return toShiftDto(db, row);
}

/**
 * Corrects a stock count. A DA may correct the opening count of their own open work day; a
 * Manager may correct any count of any work day, with a reason. Old and new numbers are audited.
 */
export async function updateCounts(
  db: Db,
  context: RequestContext,
  actor: Actor,
  shiftId: string,
  input: { kind: StockCountKind; counts: CountLine[]; reason?: string | undefined },
  now: Date,
): Promise<ShiftDetailDto> {
  const settings = await getSettings(db);
  await db.transaction(async (tx) => {
    const [shift] = await tx.select().from(shifts).where(eq(shifts.id, shiftId)).for('update');
    if (!shift) throw new AppError('NOT_FOUND');
    if (actor.role === 'BA') {
      if (shift.baId !== actor.id) throw new AppError('NOT_FOUND');
      if (shift.status !== 'OPEN' || input.kind !== 'BUKA') throw new AppError('SHIFT_CLOSED');
    } else {
      if (!input.reason) {
        throw new AppError('VALIDATION_FAILED', {
          fields: [{ path: 'reason', message: 'required' }],
        });
      }
      if (input.kind === 'TUTUP' && shift.status !== 'CLOSED') {
        throw new AppError('SHIFT_NOT_OPEN');
      }
    }
    await validateCounts(tx, input.counts, settings.max_stock_qty);
    const before = await readCounts(tx, shiftId, input.kind);
    await writeCounts(tx, shiftId, input.kind, input.counts, now);
    await writeAudit(tx, context, {
      action: 'shift.counts_corrected',
      entityType: 'shift',
      entityId: shiftId,
      before: { kind: input.kind, counts: before },
      after: { kind: input.kind, counts: input.counts },
      reason: input.reason ?? null,
    });
  });
  await safeRecompute(db, shiftId, now);
  return getShiftDetail(db, actor, shiftId);
}

/**
 * Manager only: closes a work day that the DA never closed. The reason is required and audited.
 * There is no closing count (nobody counted); the day is closed so it stops showing as open, and a
 * Manager can add the count later with a stock correction. The sales stay as they were recorded.
 */
export async function closeShiftForBa(
  db: Db,
  context: RequestContext,
  shiftId: string,
  reason: string,
  now: Date,
): Promise<ShiftDto> {
  const row = await db.transaction(async (tx) => {
    const [shift] = await tx.select().from(shifts).where(eq(shifts.id, shiftId)).for('update');
    if (!shift) throw new AppError('NOT_FOUND');
    if (shift.status !== 'OPEN') throw new AppError('CONFLICT', { field: 'status' });
    const [closed] = await tx
      .update(shifts)
      .set({ status: 'CLOSED', closedAt: now })
      .where(eq(shifts.id, shiftId))
      .returning();
    if (!closed) throw new AppError('NOT_FOUND');
    await writeAudit(tx, context, {
      action: 'shift.closed_by_manager',
      entityType: 'shift',
      entityId: shiftId,
      before: { status: 'OPEN' },
      after: { status: 'CLOSED', closingCount: false, businessDate: shift.businessDate },
      reason,
    });
    return closed;
  });
  await safeRecompute(db, shiftId, now);
  return toShiftDto(db, row);
}

/** Manager only: opens a closed work day again so the DA can close it with new numbers. */
export async function reopenShift(
  db: Db,
  context: RequestContext,
  shiftId: string,
  reason: string,
  now: Date,
): Promise<ShiftDto> {
  const row = await db.transaction(async (tx) => {
    const [shift] = await tx.select().from(shifts).where(eq(shifts.id, shiftId)).for('update');
    if (!shift) throw new AppError('NOT_FOUND');
    if (shift.status !== 'CLOSED') throw new AppError('CONFLICT', { field: 'status' });
    const [reopened] = await tx
      .update(shifts)
      .set({ status: 'OPEN', closedAt: null })
      .where(eq(shifts.id, shiftId))
      .returning();
    if (!reopened) throw new AppError('NOT_FOUND');
    await writeAudit(tx, context, {
      action: 'shift.reopened',
      entityType: 'shift',
      entityId: shiftId,
      before: { status: 'CLOSED' },
      after: { status: 'OPEN' },
      reason,
    });
    return reopened;
  });
  await safeRecompute(db, shiftId, now);
  return toShiftDto(db, row);
}

export async function getShiftDetail(db: Db, actor: Actor, id: string): Promise<ShiftDetailDto> {
  const shift = await loadShift(db, id);
  if (actor.role === 'BA' && shift.baId !== actor.id) throw new AppError('NOT_FOUND');
  const totals = await shiftTotals(db, id);
  return {
    ...(await toShiftDto(db, shift)),
    opening: await readCounts(db, id, 'BUKA'),
    closing: await readCounts(db, id, 'TUTUP'),
    ...totals,
  };
}

/** The DA's own work days, newest first, with totals. Read only. */
export async function listHistory(
  db: Db,
  baId: string,
  options: { limit: number; before?: string | undefined },
): Promise<{ items: HistoryDayDto[]; nextBefore: BusinessDate | null }> {
  const rows = await db
    .select({
      shiftId: shifts.id,
      businessDate: shifts.businessDate,
      status: shifts.status,
      workShift: shifts.workShift,
      outletName: outlets.name,
      transactions: sql<number>`count(distinct ${sales.id}) filter (where ${sales.voidedAt} is null)::int`,
      units: sql<number>`coalesce(sum(${saleItems.qty}) filter (where ${sales.voidedAt} is null), 0)::int`,
    })
    .from(shifts)
    .innerJoin(outlets, eq(outlets.id, shifts.outletId))
    .leftJoin(sales, eq(sales.shiftId, shifts.id))
    .leftJoin(saleItems, eq(saleItems.saleId, sales.id))
    .where(
      and(
        eq(shifts.baId, baId),
        options.before ? lt(shifts.businessDate, options.before) : undefined,
      ),
    )
    .groupBy(shifts.id, outlets.name)
    .orderBy(desc(shifts.businessDate))
    .limit(options.limit + 1);
  const hasMore = rows.length > options.limit;
  const pageRows = hasMore ? rows.slice(0, options.limit) : rows;
  const last = pageRows[pageRows.length - 1];
  return {
    items: pageRows.map((r) => ({
      businessDate: r.businessDate,
      shiftId: r.shiftId,
      outletName: r.outletName,
      workShift: r.workShift as HistoryDayDto['workShift'],
      status: r.status as HistoryDayDto['status'],
      units: r.units,
      transactions: r.transactions,
    })),
    nextBefore: hasMore && last ? (last.businessDate as BusinessDate) : null,
  };
}

/** Work days of a period for the dashboard, newest first, with their totals. */
export async function listShifts(
  db: Db,
  query: {
    from: string;
    to: string;
    regionId?: string | undefined;
    outletId?: string | undefined;
    baId?: string | undefined;
    limit: number;
  },
): Promise<ShiftListItemDto[]> {
  const rows = await db
    .select({
      shift: shifts,
      baName: users.fullName,
      outletName: outlets.name,
      regionName: regions.name,
      transactions: sql<number>`count(distinct ${sales.id}) filter (where ${sales.voidedAt} is null)::int`,
      units: sql<number>`coalesce(sum(${saleItems.qty}) filter (where ${sales.voidedAt} is null), 0)::int`,
    })
    .from(shifts)
    .innerJoin(users, eq(users.id, shifts.baId))
    .innerJoin(outlets, eq(outlets.id, shifts.outletId))
    .innerJoin(regions, eq(regions.id, outlets.regionId))
    .leftJoin(sales, eq(sales.shiftId, shifts.id))
    .leftJoin(saleItems, eq(saleItems.saleId, sales.id))
    .where(
      and(
        gte(shifts.businessDate, query.from),
        lte(shifts.businessDate, query.to),
        query.regionId ? eq(outlets.regionId, query.regionId) : undefined,
        query.outletId ? eq(shifts.outletId, query.outletId) : undefined,
        query.baId ? eq(shifts.baId, query.baId) : undefined,
      ),
    )
    .groupBy(shifts.id, users.fullName, outlets.name, regions.name)
    .orderBy(desc(shifts.businessDate), asc(users.fullName))
    .limit(query.limit);
  return rows.map(({ shift, baName, outletName, regionName, units, transactions }) => ({
    id: shift.id,
    baId: shift.baId,
    baName,
    outletId: shift.outletId,
    outletName,
    regionName,
    businessDate: shift.businessDate,
    status: shift.status as ShiftDto['status'],
    openedAt: shift.openedAt.toISOString(),
    closedAt: shift.closedAt ? shift.closedAt.toISOString() : null,
    workShift: shift.workShift as ShiftDto['workShift'],
    units,
    transactions,
  }));
}
