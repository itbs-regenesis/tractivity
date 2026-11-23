import { type BusinessDate, businessDateOf } from './dates';

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/** How far back a device clock may be and still be believed (spec section 4). */
export const CLIENT_TIME_MAX_AGE_MS = 24 * HOUR_MS;
/** How far ahead of the server a device clock may be (ordinary clock drift). */
export const CLIENT_TIME_MAX_AHEAD_MS = 10 * MINUTE_MS;

export type OccurredAt = {
  /** The event time to use for the business date and time of day rules. */
  occurredAt: Date;
  /** True when the device time was accepted as the event time. */
  clientTimeAccepted: boolean;
};

/**
 * The server clock is authoritative. A device time is used as the event time only when it is
 * plausible: not older than a day (a DA cannot backdate) and not ahead of the server by more than
 * ordinary drift. This lets a sale made offline in the evening and synced the next morning still
 * belong to its own work day, while a wrong tablet clock can never move data to another day.
 */
export function resolveOccurredAt(clientTime: Date | null, serverNow: Date): OccurredAt {
  if (clientTime && !Number.isNaN(clientTime.getTime())) {
    const age = serverNow.getTime() - clientTime.getTime();
    if (age <= CLIENT_TIME_MAX_AGE_MS && age >= -CLIENT_TIME_MAX_AHEAD_MS) {
      return { occurredAt: clientTime, clientTimeAccepted: true };
    }
  }
  return { occurredAt: serverNow, clientTimeAccepted: false };
}

export const businessDateOfEvent = (occurredAt: Date): BusinessDate => businessDateOf(occurredAt);

/** Minutes between device and server time, positive when the device is behind (a late sync). */
export function syncLagMinutes(clientTime: Date | null, serverTime: Date): number | null {
  if (!clientTime) return null;
  return Math.floor((serverTime.getTime() - clientTime.getTime()) / MINUTE_MS);
}

/** True while a DA can still cancel a saved sale without giving a reason. */
export function withinCancelWindow(serverTime: Date, now: Date, windowMinutes: number): boolean {
  return now.getTime() - serverTime.getTime() <= windowMinutes * MINUTE_MS;
}

export type VoidVerdict =
  | { ok: true; needsReason: boolean }
  | { ok: false; reason: 'not_owner' | 'already_voided' | 'other_day' };

/**
 * A DA may void their own sale on the day it belongs to; inside the cancel window no reason is
 * needed, after it a reason is required. A Manager may void any sale, always with a reason.
 */
export function judgeVoid(input: {
  actor: 'BA' | 'MANAGER';
  actorIsOwner: boolean;
  saleBusinessDate: BusinessDate;
  voided: boolean;
  serverTime: Date;
  now: Date;
  cancelWindowMinutes: number;
}): VoidVerdict {
  if (input.voided) return { ok: false, reason: 'already_voided' };
  if (input.actor === 'MANAGER') return { ok: true, needsReason: true };
  if (!input.actorIsOwner) return { ok: false, reason: 'not_owner' };
  if (businessDateOf(input.now) !== input.saleBusinessDate) {
    return { ok: false, reason: 'other_day' };
  }
  return {
    ok: true,
    needsReason: !withinCancelWindow(input.serverTime, input.now, input.cancelWindowMinutes),
  };
}

export type CountIssue = { code: 'missing' | 'unknown' | 'invalid'; productId: string };

/**
 * Checks a stock count against the active products: every active product must be present once,
 * with a whole quantity from 0 to the maximum. Returns every problem found.
 */
export function checkStockCount(
  counts: ReadonlyArray<{ productId: string; qty: number }>,
  activeProductIds: ReadonlySet<string>,
  maxQty: number,
): CountIssue[] {
  const issues: CountIssue[] = [];
  const seen = new Set<string>();
  for (const { productId, qty } of counts) {
    if (!activeProductIds.has(productId) || seen.has(productId)) {
      issues.push({ code: 'unknown', productId });
      continue;
    }
    seen.add(productId);
    if (!Number.isInteger(qty) || qty < 0 || qty > maxQty)
      issues.push({ code: 'invalid', productId });
  }
  for (const productId of activeProductIds) {
    if (!seen.has(productId)) issues.push({ code: 'missing', productId });
  }
  return issues;
}

/**
 * Merges lines that repeat a product into one line, so a basket never has two rows for the same
 * SKU. Order of first appearance is kept.
 */
export function mergeSaleLines(
  lines: ReadonlyArray<{ productId: string; qty: number }>,
): Array<{ productId: string; qty: number }> {
  const merged = new Map<string, number>();
  for (const { productId, qty } of lines) merged.set(productId, (merged.get(productId) ?? 0) + qty);
  return [...merged].map(([productId, qty]) => ({ productId, qty }));
}

/** The seam for the future per unit verification (spec section 13). Only the aggregate exists. */
export interface SaleVerifier {
  /** Returns the quantity of this line that can be confirmed. */
  verify(line: { productId: string; qty: number; serial?: string | null }): number;
}

/** Trusts the aggregate quantity: no serial numbers are checked yet. */
export const aggregateVerifier: SaleVerifier = {
  verify: (line) => line.qty,
};
