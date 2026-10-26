/**
 * Business time. Instants are stored as UTC (timestamptz); the business day, week and month are
 * Asia/Jakarta. Jakarta has been a fixed UTC+7 with no daylight saving since 1964, so offset
 * arithmetic is exact and needs no timezone database. tests/unit/dates.test.ts cross checks this
 * against Intl for random instants.
 */

export const BUSINESS_TIME_ZONE = 'Asia/Jakarta';
export const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** 'YYYY-MM-DD' in Asia/Jakarta. */
export type BusinessDate = string & { readonly __brand: 'BusinessDate' };
/** 'YYYY-MM' calendar month in Asia/Jakarta. */
export type YearMonth = string & { readonly __brand: 'YearMonth' };

const BUSINESS_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const YEAR_MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0');
}

/** Wall clock components of an instant as seen in Jakarta. Month is 1 to 12. */
function jakartaParts(instant: Date): { year: number; month: number; day: number } {
  if (Number.isNaN(instant.getTime())) throw new RangeError('Invalid date');
  const shifted = new Date(instant.getTime() + JAKARTA_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

export function businessDateOf(instant: Date): BusinessDate {
  const { year, month, day } = jakartaParts(instant);
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}` as BusinessDate;
}

export function yearMonthOf(instant: Date): YearMonth {
  const { year, month } = jakartaParts(instant);
  return `${pad(year, 4)}-${pad(month, 2)}` as YearMonth;
}

export function parseBusinessDate(text: string): BusinessDate {
  const match = BUSINESS_DATE_PATTERN.exec(text);
  if (!match) throw new RangeError(`Not a business date: ${text}`);
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new RangeError(`Not a real date: ${text}`);
  }
  return text as BusinessDate;
}

export function parseYearMonth(text: string): YearMonth {
  if (!YEAR_MONTH_PATTERN.test(text)) throw new RangeError(`Not a year-month: ${text}`);
  return text as YearMonth;
}

/** The instant of 00:00:00 Jakarta on a business date. */
export function startOfBusinessDate(date: BusinessDate): Date {
  const match = BUSINESS_DATE_PATTERN.exec(parseBusinessDate(date));
  const [year, month, day] = [Number(match?.[1]), Number(match?.[2]), Number(match?.[3])];
  return new Date(Date.UTC(year, month - 1, day) - JAKARTA_OFFSET_MS);
}

export function addDays(date: BusinessDate, days: number): BusinessDate {
  if (!Number.isInteger(days)) throw new RangeError('days must be an integer');
  return businessDateOf(new Date(startOfBusinessDate(date).getTime() + days * DAY_MS));
}

/** 1 = Monday ... 7 = Sunday (ISO 8601). Matches promotions.days_of_week. */
export function isoWeekday(date: BusinessDate): number {
  const shifted = new Date(startOfBusinessDate(date).getTime() + JAKARTA_OFFSET_MS);
  const day = shifted.getUTCDay(); // 0 = Sunday
  return day === 0 ? 7 : day;
}

/** The Monday that starts the week containing the date. Weeks start on Monday. */
export function weekStartOf(date: BusinessDate): BusinessDate {
  return addDays(date, -(isoWeekday(date) - 1));
}

export function daysInMonth(month: YearMonth): number {
  const match = YEAR_MONTH_PATTERN.exec(parseYearMonth(month));
  const [year, m] = [Number(match?.[1]), Number(match?.[2])];
  return new Date(Date.UTC(year, m, 0)).getUTCDate();
}

/** [start, end) of a Jakarta calendar month as UTC instants. */
export function monthBounds(month: YearMonth): { start: Date; end: Date } {
  const match = YEAR_MONTH_PATTERN.exec(parseYearMonth(month));
  const [year, m] = [Number(match?.[1]), Number(match?.[2])];
  return {
    start: new Date(Date.UTC(year, m - 1, 1) - JAKARTA_OFFSET_MS),
    end: new Date(Date.UTC(year, m, 1) - JAKARTA_OFFSET_MS),
  };
}

export function firstDayOf(month: YearMonth): BusinessDate {
  return `${month}-01` as BusinessDate;
}

export function previousMonth(month: YearMonth): YearMonth {
  return yearMonthOf(new Date(monthBounds(month).start.getTime() - 1));
}

export function nextMonth(month: YearMonth): YearMonth {
  return yearMonthOf(monthBounds(month).end);
}

/** The last calendar day of a month. */
export function lastDayOf(month: YearMonth): BusinessDate {
  return addDays(firstDayOf(month), daysInMonth(month) - 1);
}

/** The month a business date falls in. */
export function monthOfDate(date: BusinessDate): YearMonth {
  return parseYearMonth(parseBusinessDate(date).slice(0, 7));
}

/** The Sunday that ends the week containing the date. */
export function weekEndOf(date: BusinessDate): BusinessDate {
  return addDays(weekStartOf(date), 6);
}

/** Whole days from a to b (b minus a). Negative when b is earlier. */
export function daysBetween(a: BusinessDate, b: BusinessDate): number {
  return Math.round((startOfBusinessDate(b).getTime() - startOfBusinessDate(a).getTime()) / DAY_MS);
}

/** Every business date from `from` to `to`, both included. Empty when `to` is before `from`. */
export function eachDay(from: BusinessDate, to: BusinessDate): BusinessDate[] {
  const count = daysBetween(from, to) + 1;
  return Array.from({ length: Math.max(0, count) }, (_, i) => addDays(from, i));
}

/** Minutes since midnight Jakarta, 0 to 1439. */
export function minutesOfDay(instant: Date): number {
  const shifted = new Date(instant.getTime() + JAKARTA_OFFSET_MS);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}

/** 'HH:MM' to minutes since midnight. Throws on anything else. */
export function parseClock(text: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(text);
  if (!match) throw new RangeError(`Not a clock time: ${text}`);
  return Number(match[1]) * 60 + Number(match[2]);
}
