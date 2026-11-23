import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  like,
  lt,
  lte,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  type AnomalyThresholds,
  type Finding,
  findShiftAnomalies,
  outlierFindings,
  type ShiftInput,
} from '@/domain/anomaly/rules';
import {
  addDays,
  type BusinessDate,
  businessDateOf,
  eachDay,
  monthBounds,
  monthOfDate,
  type YearMonth,
} from '@/domain/dates';
import type { AnomalyKind } from '@/domain/enums';
import { AppError } from '@/domain/errors';
import type { AnomalyDto } from '@/lib/api-schemas-dash';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db, Tx } from '../db/client';
import { newId } from '../db/ids';
import { anomalyFlags, outlets, saleItems, sales, shifts, stockCounts, users } from '../db/schema';
import { decodeCursor, encodeCursor } from '../http/cursor';
import { getSettings } from './settings';

/** The per shift kinds. Their flags are resolved automatically when a recompute no longer finds them. */
const SHIFT_KINDS: AnomalyKind[] = [
  'STOK_BERTAMBAH',
  'KLAIM_MELEBIHI_SELISIH',
  'TRANSAKSI_BERUNTUN',
  'DI_LUAR_JAM',
  'SINKRON_TERTUNDA',
  'HARI_TIDAK_DITUTUP',
];

export async function thresholdsFrom(db: Db | Tx): Promise<AnomalyThresholds> {
  const s = await getSettings(db);
  return {
    lateSyncMinutes: s.late_sync_minutes,
    burstCount: s.burst_count,
    burstWindowSeconds: s.burst_window_seconds,
    hoursStart: s.hours_start,
    hoursEnd: s.hours_end,
    outlierSd: s.outlier_sd,
  };
}

async function upsertFindings(
  tx: Tx,
  findings: Finding[],
  isDummy: boolean,
  now: Date,
): Promise<void> {
  for (const f of findings) {
    await tx
      .insert(anomalyFlags)
      .values({
        id: newId(),
        kind: f.kind,
        baId: f.baId,
        outletId: f.outletId,
        businessDate: f.businessDate,
        detail: f.detail,
        dedupeKey: f.dedupeKey,
        isDummy,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: anomalyFlags.dedupeKey,
        set: { detail: f.detail, updatedAt: now },
        // a flag somebody already looked at or dismissed keeps its status and its text
        setWhere: eq(anomalyFlags.status, 'BARU'),
      });
  }
}

async function loadShiftInput(
  db: Db | Tx,
  shiftId: string,
): Promise<(ShiftInput & { isDummy: boolean }) | null> {
  const [row] = await db
    .select({ shift: shifts, opensAt: outlets.opensAt, closesAt: outlets.closesAt })
    .from(shifts)
    .innerJoin(outlets, eq(outlets.id, shifts.outletId))
    .where(eq(shifts.id, shiftId));
  if (!row) return null;

  const counts = await db
    .select({ kind: stockCounts.kind, productId: stockCounts.productId, qty: stockCounts.qty })
    .from(stockCounts)
    .where(eq(stockCounts.shiftId, shiftId));
  const opening = new Map<string, number>();
  const closing = new Map<string, number>();
  for (const c of counts) (c.kind === 'BUKA' ? opening : closing).set(c.productId, c.qty);

  const saleRows = await db
    .select()
    .from(sales)
    .where(and(eq(sales.shiftId, shiftId), isNull(sales.voidedAt)));
  const items = saleRows.length
    ? await db
        .select({ saleId: saleItems.saleId, productId: saleItems.productId, qty: saleItems.qty })
        .from(saleItems)
        .where(
          inArray(
            saleItems.saleId,
            saleRows.map((s) => s.id),
          ),
        )
    : [];

  return {
    shiftId,
    baId: row.shift.baId,
    outletId: row.shift.outletId,
    businessDate: row.shift.businessDate as BusinessDate,
    status: row.shift.status as 'OPEN' | 'CLOSED',
    opening,
    closing: row.shift.status === 'CLOSED' ? closing : null,
    sales: saleRows.map((s) => ({
      id: s.id,
      occurredAt: s.occurredAt,
      serverTime: s.serverTime,
      clientTime: s.clientTime,
      items: items.filter((i) => i.saleId === s.id),
    })),
    outletOpensAt: row.opensAt,
    outletClosesAt: row.closesAt,
    isDummy: row.shift.isDummy,
  };
}

/** Recomputes every per shift flag of one work day. Safe to run any number of times. */
export async function recomputeShift(db: Db, shiftId: string, now: Date): Promise<number> {
  const thresholds = await thresholdsFrom(db);
  const today = businessDateOf(now);
  return db.transaction(async (tx) => {
    const input = await loadShiftInput(tx, shiftId);
    if (!input) return 0;
    const findings = findShiftAnomalies(input, thresholds, today);
    await upsertFindings(tx, findings, input.isDummy, now);

    // Flags this shift had that the rules no longer produce (a sale was voided, stock fixed).
    const keep = new Set(findings.map((f) => f.dedupeKey));
    const existing = await tx
      .select({ id: anomalyFlags.id, key: anomalyFlags.dedupeKey, detail: anomalyFlags.detail })
      .from(anomalyFlags)
      .where(
        and(
          eq(anomalyFlags.status, 'BARU'),
          inArray(
            anomalyFlags.dedupeKey,
            SHIFT_KINDS.map((k) => `${k}:${shiftId}`),
          ),
        ),
      );
    for (const flag of existing) {
      if (keep.has(flag.key)) continue;
      await tx
        .update(anomalyFlags)
        .set({ status: 'ABAIKAN', detail: { ...flag.detail, autoResolved: true }, updatedAt: now })
        .where(eq(anomalyFlags.id, flag.id));
    }
    return findings.length;
  });
}

/** Units per active day of every DA in a month, the input of the outlier rule. */
export async function monthlyPerBa(db: Db | Tx, month: YearMonth) {
  const { start, end } = monthBounds(month);
  const first = businessDateOf(start);
  const last = addDays(businessDateOf(end), -1);
  const active = await db
    .select({ baId: shifts.baId, days: sql<number>`count(*)::int` })
    .from(shifts)
    .where(and(gte(shifts.businessDate, first), lte(shifts.businessDate, last)))
    .groupBy(shifts.baId);
  const units = await db
    .select({ baId: sales.baId, units: sql<number>`coalesce(sum(${saleItems.qty}), 0)::int` })
    .from(sales)
    .innerJoin(saleItems, eq(saleItems.saleId, sales.id))
    .where(
      and(gte(sales.businessDate, first), lte(sales.businessDate, last), isNull(sales.voidedAt)),
    )
    .groupBy(sales.baId);
  const unitMap = new Map(units.map((u) => [u.baId, u.units]));
  return active.map((a) => ({ baId: a.baId, activeDays: a.days, units: unitMap.get(a.baId) ?? 0 }));
}

/** Recomputes the outlier flags of a month. */
export async function recomputeOutliers(db: Db, month: YearMonth, now: Date): Promise<number> {
  const thresholds = await thresholdsFrom(db);
  const rows = await monthlyPerBa(db, month);
  const findings = outlierFindings(rows, month, thresholds);
  const dummyBas = new Set(
    (await db.select({ id: users.id }).from(users).where(eq(users.isDummy, true))).map((u) => u.id),
  );
  await db.transaction(async (tx) => {
    for (const f of findings) await upsertFindings(tx, [f], dummyBas.has(f.baId), now);
    const keep = new Set(findings.map((f) => f.dedupeKey));
    const existing = await tx
      .select({ id: anomalyFlags.id, key: anomalyFlags.dedupeKey, detail: anomalyFlags.detail })
      .from(anomalyFlags)
      .where(
        and(eq(anomalyFlags.status, 'BARU'), like(anomalyFlags.dedupeKey, `BA_OUTLIER:%:${month}`)),
      );
    for (const flag of existing) {
      if (keep.has(flag.key)) continue;
      await tx
        .update(anomalyFlags)
        .set({ status: 'ABAIKAN', detail: { ...flag.detail, autoResolved: true }, updatedAt: now })
        .where(eq(anomalyFlags.id, flag.id));
    }
  });
  return findings.length;
}

/** Recomputes every work day between two dates (inclusive) and the months they touch. */
export async function recomputeRange(
  db: Db,
  from: BusinessDate,
  to: BusinessDate,
  now: Date,
): Promise<{ shifts: number; flags: number }> {
  const rows = await db
    .select({ id: shifts.id })
    .from(shifts)
    .where(and(gte(shifts.businessDate, from), lte(shifts.businessDate, to)));
  let flags = 0;
  for (const row of rows) flags += await recomputeShift(db, row.id, now);
  const months = new Set(eachDay(from, to).map((d) => monthOfDate(d)));
  for (const month of months) flags += await recomputeOutliers(db, month, now);
  return { shifts: rows.length, flags };
}

/** What the periodic job does: the last few days, and the running month's outliers. */
export async function runAnomalyJob(db: Db, now: Date): Promise<{ shifts: number; flags: number }> {
  const today = businessDateOf(now);
  return recomputeRange(db, addDays(today, -3), today, now);
}

// ---- reading and marking -------------------------------------------------------------------

const seer = alias(users, 'seer');
const person = alias(users, 'person');

export async function listAnomalies(
  db: Db,
  options: {
    status?: string | undefined;
    kind?: string | undefined;
    baId?: string | undefined;
    from?: string | undefined;
    to?: string | undefined;
    limit: number;
    cursor?: string | undefined;
  },
): Promise<{ items: AnomalyDto[]; nextCursor: string | null }> {
  const conditions: SQL[] = [];
  if (options.status) conditions.push(eq(anomalyFlags.status, options.status));
  if (options.kind) conditions.push(eq(anomalyFlags.kind, options.kind));
  if (options.baId) conditions.push(eq(anomalyFlags.baId, options.baId));
  if (options.from) conditions.push(gte(anomalyFlags.businessDate, options.from));
  if (options.to) conditions.push(lte(anomalyFlags.businessDate, options.to));
  if (options.cursor) {
    const [date, id] = decodeCursor(options.cursor, 2) as [string, string];
    const after = or(
      lt(anomalyFlags.businessDate, date),
      and(eq(anomalyFlags.businessDate, date), lt(anomalyFlags.id, id)),
    );
    if (after) conditions.push(after);
  }
  const rows = await db
    .select({
      flag: anomalyFlags,
      baName: person.fullName,
      outletName: outlets.name,
      seenByName: seer.fullName,
    })
    .from(anomalyFlags)
    .innerJoin(person, eq(person.id, anomalyFlags.baId))
    .leftJoin(outlets, eq(outlets.id, anomalyFlags.outletId))
    .leftJoin(seer, eq(seer.id, anomalyFlags.seenBy))
    .where(and(...conditions))
    .orderBy(desc(anomalyFlags.businessDate), desc(anomalyFlags.id))
    .limit(options.limit + 1);
  const hasMore = rows.length > options.limit;
  const pageRows = hasMore ? rows.slice(0, options.limit) : rows;
  const items: AnomalyDto[] = pageRows.map(({ flag, baName, outletName, seenByName }) => ({
    id: flag.id,
    kind: flag.kind as AnomalyKind,
    baId: flag.baId,
    baName,
    outletId: flag.outletId,
    outletName,
    businessDate: flag.businessDate,
    detail: flag.detail,
    status: flag.status as AnomalyDto['status'],
    seenByName,
    seenAt: flag.seenAt ? flag.seenAt.toISOString() : null,
    createdAt: flag.createdAt.toISOString(),
  }));
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: hasMore && last ? encodeCursor([last.businessDate, last.id]) : null,
  };
}

export async function anomalySummary(
  db: Db,
): Promise<{ newCount: number; byKind: Record<string, number> }> {
  const rows = await db
    .select({ kind: anomalyFlags.kind, n: count() })
    .from(anomalyFlags)
    .where(eq(anomalyFlags.status, 'BARU'))
    .groupBy(anomalyFlags.kind);
  return {
    newCount: rows.reduce((sum, r) => sum + r.n, 0),
    byKind: Object.fromEntries(rows.map((r) => [r.kind, r.n])),
  };
}

/** Manager or SPV marks a flag as seen or dismisses it. Never a penalty, only a note. */
export async function markAnomaly(
  db: Db,
  context: RequestContext,
  id: string,
  status: 'BARU' | 'DILIHAT' | 'ABAIKAN',
  now: Date,
): Promise<void> {
  await db.transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(anomalyFlags)
      .where(eq(anomalyFlags.id, id))
      .for('update');
    if (!before) throw new AppError('NOT_FOUND');
    await tx
      .update(anomalyFlags)
      .set({
        status,
        seenBy: status === 'BARU' ? null : context.actorUserId,
        seenAt: status === 'BARU' ? null : now,
        updatedAt: now,
      })
      .where(eq(anomalyFlags.id, id));
    await writeAudit(tx, context, {
      action: 'anomaly.marked',
      entityType: 'anomaly',
      entityId: id,
      before: { status: before.status },
      after: { status },
    });
  });
}
