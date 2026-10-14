/**
 * Target pace (spec 4.8). Pure and integer only: attainment and projection are basis points
 * (10000 = 100 percent), amounts are whole rupiah or units, nothing is a float.
 *
 * The month is judged against the Asia/Jakarta business date `today`:
 * - a past month is finished: projection equals achievement, nothing is left to sell;
 * - the current month projects linearly from the days elapsed (today counts as elapsed);
 * - a future month has not started: nothing is behind yet.
 */
import {
  type BusinessDate,
  daysInMonth,
  startOfBusinessDate,
  type YearMonth,
  yearMonthOf,
} from './dates';
import { roundDivHalfUp } from './money';

export const PACE_STATUSES = ['on_track', 'watch', 'behind', 'no_target'] as const;
export type PaceStatus = (typeof PACE_STATUSES)[number];

/** Thresholds of 4.8, in basis points of the target. */
export const ON_TRACK_BPS = 10_000;
export const WATCH_BPS = 8_000;

export type Pace = {
  status: PaceStatus;
  /** achieved / target, 0 when there is no target. Never below zero. */
  attainmentBps: number;
  /** linear projection of the whole month / target */
  projectedBps: number;
  /** share of the month that has passed */
  elapsedBps: number;
  /** projected total at the end of the month */
  projected: number;
  /** what must be sold per remaining day to still reach the target (rounded up) */
  requiredPerDay: number;
  /** remaining days used for requiredPerDay (after today; today itself on the last day) */
  daysLeft: number;
};

const bps = (numerator: number, denominator: number): number =>
  denominator <= 0 ? 0 : roundDivHalfUp(BigInt(Math.max(0, numerator)) * 10_000n, denominator);

function dayOfMonth(today: BusinessDate): number {
  return Number(today.slice(8, 10));
}

export function paceOf(
  target: number,
  achieved: number,
  month: YearMonth,
  today: BusinessDate,
): Pace {
  const total = daysInMonth(month);
  const current = yearMonthOf(startOfBusinessDate(today));
  const isPast = month < current;
  const isFuture = month > current;

  const elapsedDays = isPast ? total : isFuture ? 0 : dayOfMonth(today);
  const daysLeft = isPast ? 0 : isFuture ? total : Math.max(1, total - elapsedDays);
  const positive = Math.max(0, achieved);

  let projected: number;
  if (isPast || elapsedDays === 0) projected = positive;
  else projected = roundDivHalfUp(BigInt(positive) * BigInt(total), elapsedDays);

  const attainmentBps = bps(positive, target);
  const projectedBps = bps(projected, target);
  const missing = Math.max(0, target - positive);
  const requiredPerDay = daysLeft === 0 ? 0 : Math.ceil(missing / daysLeft);

  let status: PaceStatus;
  if (target <= 0) status = 'no_target';
  else if (isFuture || projectedBps >= ON_TRACK_BPS) status = 'on_track';
  else if (projectedBps >= WATCH_BPS) status = 'watch';
  else status = 'behind';

  return {
    status,
    attainmentBps,
    projectedBps,
    elapsedBps: bps(elapsedDays, total),
    projected,
    requiredPerDay,
    daysLeft,
  };
}

/** Milestones that raise a notification (spec 9.4): the share of the revenue target reached. */
export const MILESTONES = [50, 80, 100] as const;

/** The highest milestone (in percent) that `attainmentBps` has reached, or null. */
export function milestoneReached(attainmentBps: number): number | null {
  let reached: number | null = null;
  for (const milestone of MILESTONES) {
    if (attainmentBps >= milestone * 100) reached = milestone;
  }
  return reached;
}
