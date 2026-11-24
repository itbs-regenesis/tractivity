/**
 * Anomaly rules (spec section 9). Pure functions from a shift's facts to findings. A finding is
 * something worth a look, never a penalty. Each finding has a dedupe key so recomputing the same
 * day any number of times yields the same flags.
 */
import {
  addDays,
  type BusinessDate,
  lastDayOf,
  minutesOfDay,
  parseClock,
  type YearMonth,
} from '../dates';
import type { AnomalyKind } from '../enums';

export type AnomalyThresholds = {
  lateSyncMinutes: number;
  burstCount: number;
  burstWindowSeconds: number;
  hoursStart: string;
  hoursEnd: string;
  outlierSd: number;
};

export type ShiftSale = {
  id: string;
  occurredAt: Date;
  serverTime: Date;
  clientTime: Date | null;
  items: ReadonlyArray<{ productId: string; qty: number }>;
};

export type ShiftInput = {
  shiftId: string;
  baId: string;
  outletId: string;
  businessDate: BusinessDate;
  status: 'OPEN' | 'CLOSED';
  opening: ReadonlyMap<string, number>;
  /** Null until the day is closed. */
  closing: ReadonlyMap<string, number> | null;
  /** Sales that are not voided. */
  sales: ReadonlyArray<ShiftSale>;
  outletOpensAt: string | null;
  outletClosesAt: string | null;
};

export type Finding = {
  kind: AnomalyKind;
  baId: string;
  outletId: string | null;
  businessDate: BusinessDate;
  dedupeKey: string;
  detail: Record<string, unknown>;
};

const finding = (
  kind: AnomalyKind,
  shift: ShiftInput,
  detail: Record<string, unknown>,
): Finding => ({
  kind,
  baId: shift.baId,
  outletId: shift.outletId,
  businessDate: shift.businessDate,
  dedupeKey: `${kind}:${shift.shiftId}`,
  detail,
});

/**
 * Products whose closing count is above the opening count: stock was probably added. A product that
 * was counted only at the end of the day has nothing to compare with: it is left out, never read as
 * an opening count of 0 (a day that counted 14 of 31 products must not look like added stock).
 */
export function addedStock(shift: ShiftInput): Array<{ productId: string; added: number }> {
  if (!shift.closing) return [];
  const added: Array<{ productId: string; added: number }> = [];
  for (const [productId, closing] of shift.closing) {
    const opening = shift.opening.get(productId);
    if (opening === undefined) continue;
    if (closing > opening) added.push({ productId, added: closing - opening });
  }
  return added.sort((a, b) => a.productId.localeCompare(b.productId));
}

export function stockAddedFinding(shift: ShiftInput): Finding | null {
  const added = addedStock(shift);
  return added.length === 0 ? null : finding('STOK_BERTAMBAH', shift, { products: added });
}

/** Units claimed per product over the sales of the shift. */
export function claimedUnits(shift: ShiftInput): Map<string, number> {
  const claimed = new Map<string, number>();
  for (const sale of shift.sales) {
    for (const item of sale.items) {
      claimed.set(item.productId, (claimed.get(item.productId) ?? 0) + item.qty);
    }
  }
  return claimed;
}

/**
 * Claims above the drop in stock (opening minus closing). Products where stock grew are left out
 * of this check, because the drop is meaningless there. A restock during the day explains it
 * innocently, which the screen says.
 */
export function claimExceedsFinding(shift: ShiftInput): Finding | null {
  if (!shift.closing) return null;
  const skip = new Set(addedStock(shift).map((a) => a.productId));
  const claimed = claimedUnits(shift);
  const over: Array<{ productId: string; claimed: number; drop: number }> = [];
  for (const [productId, qty] of claimed) {
    if (skip.has(productId)) continue;
    // a product without an opening or a closing count has no drop to compare with: not checked
    const opening = shift.opening.get(productId);
    const closing = shift.closing.get(productId);
    if (opening === undefined || closing === undefined) continue;
    const drop = opening - closing;
    if (qty > drop) over.push({ productId, claimed: qty, drop });
  }
  over.sort((a, b) => a.productId.localeCompare(b.productId));
  return over.length === 0 ? null : finding('KLAIM_MELEBIHI_SELISIH', shift, { products: over });
}

/** The densest run of sales: the most sales inside any window of `windowSeconds`. */
export function densestBurst(
  times: ReadonlyArray<Date>,
  windowSeconds: number,
): { count: number; start: Date } | null {
  if (times.length === 0) return null;
  const sorted = times.map((t) => t.getTime()).sort((a, b) => a - b);
  const span = windowSeconds * 1000;
  let best = { count: 0, start: sorted[0] as number };
  let left = 0;
  for (let right = 0; right < sorted.length; right++) {
    while ((sorted[right] as number) - (sorted[left] as number) > span) left++;
    const count = right - left + 1;
    if (count > best.count) best = { count, start: sorted[left] as number };
  }
  return { count: best.count, start: new Date(best.start) };
}

export function burstFinding(shift: ShiftInput, t: AnomalyThresholds): Finding | null {
  const burst = densestBurst(
    shift.sales.map((s) => s.occurredAt),
    t.burstWindowSeconds,
  );
  if (!burst || burst.count < t.burstCount) return null;
  return finding('TRANSAKSI_BERUNTUN', shift, {
    count: burst.count,
    windowSeconds: t.burstWindowSeconds,
    startedAt: burst.start.toISOString(),
  });
}

/** Opening and closing minute of day for a shift's outlet, falling back to the reasonable hours. */
export function allowedHours(
  shift: ShiftInput,
  t: AnomalyThresholds,
): { from: number; to: number } {
  return {
    from: parseClock(shift.outletOpensAt ?? t.hoursStart),
    to: parseClock(shift.outletClosesAt ?? t.hoursEnd),
  };
}

export function offHoursFinding(shift: ShiftInput, t: AnomalyThresholds): Finding | null {
  const { from, to } = allowedHours(shift, t);
  const outside = shift.sales.filter((s) => {
    const minute = minutesOfDay(s.occurredAt);
    return minute < from || minute > to;
  });
  if (outside.length === 0) return null;
  return finding('DI_LUAR_JAM', shift, {
    count: outside.length,
    from: shift.outletOpensAt ?? t.hoursStart,
    to: shift.outletClosesAt ?? t.hoursEnd,
    saleIds: outside.slice(0, 10).map((s) => s.id),
  });
}

/** Device and server clocks differ by more than the threshold (an offline sale synced late). */
export function lateSyncFinding(shift: ShiftInput, t: AnomalyThresholds): Finding | null {
  const late = shift.sales.flatMap((s) => {
    if (!s.clientTime) return [];
    const minutes = Math.floor((s.serverTime.getTime() - s.clientTime.getTime()) / 60000);
    return Math.abs(minutes) > t.lateSyncMinutes ? [{ id: s.id, minutes }] : [];
  });
  if (late.length === 0) return null;
  return finding('SINKRON_TERTUNDA', shift, {
    count: late.length,
    maxMinutes: late.reduce((max, l) => (Math.abs(l.minutes) > Math.abs(max) ? l.minutes : max), 0),
    saleIds: late.slice(0, 10).map((l) => l.id),
  });
}

/** An open day that nobody closed by the end of the following day. */
export function unclosedFinding(shift: ShiftInput, today: BusinessDate): Finding | null {
  if (shift.status !== 'OPEN') return null;
  if (today < addDays(shift.businessDate, 2)) return null;
  return finding('HARI_TIDAK_DITUTUP', shift, { openedFor: shift.businessDate });
}

/** Every per shift rule, in a stable order. */
export function findShiftAnomalies(
  shift: ShiftInput,
  t: AnomalyThresholds,
  today: BusinessDate,
): Finding[] {
  return [
    stockAddedFinding(shift),
    claimExceedsFinding(shift),
    burstFinding(shift, t),
    offHoursFinding(shift, t),
    lateSyncFinding(shift, t),
    unclosedFinding(shift, today),
  ].filter((f): f is Finding => f !== null);
}

export type MonthlyBa = { baId: string; units: number; activeDays: number };

export function mean(values: ReadonlyArray<number>): number {
  return values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;
}

/** Population standard deviation. */
export function standardDeviation(values: ReadonlyArray<number>): number {
  if (values.length === 0) return 0;
  const m = mean(values);
  return Math.sqrt(mean(values.map((v) => (v - m) ** 2)));
}

/** At least this many other DA are needed for a standard deviation to mean anything. */
export const MIN_PEERS_FOR_OUTLIER = 3;
/** A DA with fewer active days than this is not judged: one big day would decide it. */
export const MIN_DAYS_FOR_OUTLIER = 3;

/**
 * A DA whose units per active day sit more than `outlierSd` standard deviations above the mean of
 * the other DA in the same month. Only the high side is flagged (spec section 9).
 */
export function outlierFindings(
  rows: ReadonlyArray<MonthlyBa>,
  month: YearMonth,
  t: AnomalyThresholds,
): Finding[] {
  const rated = rows
    .filter((r) => r.activeDays >= MIN_DAYS_FOR_OUTLIER)
    .map((r) => ({ ...r, perDay: r.units / r.activeDays }));
  const findings: Finding[] = [];
  for (const row of rated) {
    const peers = rated.filter((r) => r.baId !== row.baId).map((r) => r.perDay);
    if (peers.length < MIN_PEERS_FOR_OUTLIER) continue;
    const m = mean(peers);
    const sd = standardDeviation(peers);
    if (sd <= 0 || row.perDay <= m + t.outlierSd * sd) continue;
    findings.push({
      kind: 'BA_OUTLIER',
      baId: row.baId,
      outletId: null,
      businessDate: lastDayOf(month),
      dedupeKey: `BA_OUTLIER:${row.baId}:${month}`,
      detail: {
        month,
        unitsPerDay: Number(row.perDay.toFixed(2)),
        peerMean: Number(m.toFixed(2)),
        peerSd: Number(sd.toFixed(2)),
        sdAbove: Number(((row.perDay - m) / sd).toFixed(2)),
      },
    });
  }
  return findings;
}
