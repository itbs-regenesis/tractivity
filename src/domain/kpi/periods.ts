import {
  type BusinessDate,
  daysBetween,
  firstDayOf,
  lastDayOf,
  monthOfDate,
  weekEndOf,
  weekStartOf,
} from '../dates';
import type { KpiPeriod } from '../enums';
import type { DateWindow } from './types';

/** The calendar window of a daily, weekly (Monday to Sunday) or monthly period containing a date. */
export function windowFor(period: Exclude<KpiPeriod, 'RANGE'>, anchor: BusinessDate): DateWindow {
  switch (period) {
    case 'DAILY':
      return { start: anchor, end: anchor };
    case 'WEEKLY':
      return { start: weekStartOf(anchor), end: weekEndOf(anchor) };
    case 'MONTHLY': {
      const month = monthOfDate(anchor);
      return { start: firstDayOf(month), end: lastDayOf(month) };
    }
  }
}

/**
 * The date whose version of the KPI and target applies to a period: the end of the period, but
 * never later than today. A change that takes effect after a period ended therefore never
 * rewrites that period, while the running period always uses the latest version.
 */
export function referenceDate(window: DateWindow, today: BusinessDate): BusinessDate {
  return window.end < today ? window.end : today;
}

export function windowDays(window: DateWindow): number {
  return daysBetween(window.start, window.end) + 1;
}

export function overlaps(a: DateWindow, b: DateWindow): boolean {
  return a.start <= b.end && b.start <= a.end;
}

export function contains(window: DateWindow, date: BusinessDate): boolean {
  return window.start <= date && date <= window.end;
}

/** True when the version is in force on the date. validTo is exclusive; null is open ended. */
export function validOn(
  version: { validFrom: BusinessDate; validTo: BusinessDate | null },
  date: BusinessDate,
): boolean {
  return version.validFrom <= date && (version.validTo === null || date < version.validTo);
}
