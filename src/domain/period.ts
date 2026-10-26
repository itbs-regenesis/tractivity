import {
  addDays,
  type BusinessDate,
  firstDayOf,
  lastDayOf,
  monthOfDate,
  parseBusinessDate,
  previousMonth,
} from './dates';

/** The period presets of the dashboard filter (spec section 7). */
export const PERIOD_PRESETS = ['today', '7d', 'month', 'lastmonth', 'custom'] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

export type DateRange = { from: BusinessDate; to: BusinessDate };

export function isPreset(value: string | null | undefined): value is PeriodPreset {
  return PERIOD_PRESETS.includes(value as PeriodPreset);
}

/**
 * The dates a preset stands for, given today's business date. "7 hari" is today and the six days
 * before it; "bulan ini" runs from the first of the month to today. A custom range that is missing
 * or upside down falls back to the current month.
 */
export function rangeFor(
  preset: PeriodPreset,
  today: BusinessDate,
  custom?: { from?: string | null | undefined; to?: string | null | undefined },
): DateRange {
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case '7d':
      return { from: addDays(today, -6), to: today };
    case 'month':
      return { from: firstDayOf(monthOfDate(today)), to: today };
    case 'lastmonth': {
      const last = previousMonth(monthOfDate(today));
      return { from: firstDayOf(last), to: lastDayOf(last) };
    }
    case 'custom': {
      try {
        const from = parseBusinessDate(custom?.from ?? '');
        const to = parseBusinessDate(custom?.to ?? '');
        if (from <= to) return { from, to };
      } catch {
        // fall through to the default below
      }
      return rangeFor('month', today);
    }
  }
}
