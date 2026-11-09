/**
 * Calendar arithmetic for the date picker. Pure and string based: a day is 'YYYY-MM-DD', a month
 * is 'YYYY-MM', and everything is computed in UTC so the browser's own time zone can never move a
 * day. Weeks start on Monday, like the business week (Asia/Jakarta, Monday to Sunday).
 */

export const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;
export const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;
/** Monday first */
export const WEEKDAY_SHORT = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;
export const WEEKDAY_LONG = [
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
  'Minggu',
] as const;

export type Ym = { year: number; month: number };

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

export const toYmd = (year: number, month: number, day: number): string =>
  `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
export const toYm = (year: number, month: number): string => `${pad(year, 4)}-${pad(month)}`;

/** Reads 'YYYY-MM-DD' (or 'YYYY-MM', day 1); null when it is not a real date. */
export function parseDate(text: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(text);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = match[3] ? Number(match[3]) : 1;
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** 0 = Monday ... 6 = Sunday */
export function weekdayIndex(year: number, month: number, day: number): number {
  return (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7;
}

export function addMonths({ year, month }: Ym, delta: number): Ym {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** Moves a day by whole days (negative goes back). */
export function addDaysTo(ymd: string, delta: number): string {
  const p = parseDate(ymd);
  if (!p) return ymd;
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day + delta));
  return toYmd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** Moves a day by whole months, keeping the day when the month has it, else its last day. */
export function addMonthsTo(ymd: string, delta: number): string {
  const p = parseDate(ymd);
  if (!p) return ymd;
  const moved = addMonths(p, delta);
  return toYmd(moved.year, moved.month, Math.min(p.day, daysInMonth(moved.year, moved.month)));
}

export type Cell = { ymd: string; day: number; inMonth: boolean };

/** Six rows of seven days, Monday first, with the days of the neighbouring months greyed in. */
export function monthGrid(year: number, month: number): Cell[][] {
  const lead = weekdayIndex(year, month, 1);
  const first = addDaysTo(toYmd(year, month, 1), -lead);
  const rows: Cell[][] = [];
  for (let r = 0; r < 6; r++) {
    const row: Cell[] = [];
    for (let c = 0; c < 7; c++) {
      const ymd = addDaysTo(first, r * 7 + c);
      const p = parseDate(ymd) as { year: number; month: number; day: number };
      row.push({ ymd, day: p.day, inMonth: p.year === year && p.month === month });
    }
    rows.push(row);
  }
  return rows;
}

/** Keeps a day inside [min, max]; either bound may be missing. Works on 'YYYY-MM-DD' text. */
export function clampDate(ymd: string, min?: string, max?: string): string {
  if (min && ymd < min) return min;
  if (max && ymd > max) return max;
  return ymd;
}

/** "9 November 2026" */
export function longDate(ymd: string): string {
  const p = parseDate(ymd);
  return p ? `${p.day} ${MONTH_NAMES[p.month - 1]} ${p.year}` : ymd;
}

/** "Senin, 9 November 2026", for the name of a day button */
export function fullDate(ymd: string): string {
  const p = parseDate(ymd);
  return p ? `${WEEKDAY_LONG[weekdayIndex(p.year, p.month, p.day)]}, ${longDate(ymd)}` : ymd;
}

/** "November 2026" */
export function monthTitle(year: number, month: number): string {
  return `${MONTH_NAMES[month - 1]} ${year}`;
}
