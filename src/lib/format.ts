/**
 * The only place that formats numbers for display. Everything uses Indonesian conventions
 * (id-ID): dot as thousands separator, comma as decimal separator. scripts/check-rules.ts
 * forbids Intl and toLocale* elsewhere in src so formats cannot drift.
 */

const rupiahFormat = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

const numberFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

// Intl separates "Rp" from the digits with a no-break space; use a plain space so the text
// copies, wraps and compares predictably.
const NO_BREAK_SPACE = /\u00a0/g;

/** 1250000 -> "Rp 1.250.000". Whole rupiah only. */
export function formatRupiah(amount: number): string {
  if (!Number.isSafeInteger(amount)) throw new RangeError(`Not a whole rupiah amount: ${amount}`);
  return rupiahFormat.format(amount).replace(NO_BREAK_SPACE, ' ');
}

/** 1250 -> "1.250". For quantities and counters. */
export function formatNumber(value: number): string {
  if (!Number.isSafeInteger(value)) throw new RangeError(`Not a whole number: ${value}`);
  return numberFormat.format(value);
}

const dateTimeFormat = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** "9 Okt 2026 14.30" in Asia/Jakarta, the business time zone, whatever the phone's own zone is. */
export function formatDateTime(date: Date): string {
  return dateTimeFormat.format(date).replace(/\u00a0/g, ' ');
}

const dateFormat = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** "9 Okt 2026" in Asia/Jakarta. */
export function formatDate(date: Date): string {
  return dateFormat.format(date).replace(/\u00a0/g, ' ');
}

const timeFormat = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** "14.30" in Asia/Jakarta. */
export function formatTime(date: Date): string {
  return timeFormat.format(date).replace(/ /g, ' ');
}

const businessDayFormat = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const businessDayShort = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
});
const monthFormat = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
});

/** A business date 'YYYY-MM-DD' as "Sen, 26 Okt 2026". The date is already a Jakarta calendar day. */
export function formatBusinessDate(date: string, style: 'long' | 'short' = 'long'): string {
  const instant = new Date(`${date}T12:00:00Z`);
  return (style === 'long' ? businessDayFormat : businessDayShort)
    .format(instant)
    .replace(/ /g, ' ');
}

/** A month 'YYYY-MM' as "Oktober 2026". */
export function formatMonth(month: string): string {
  return monthFormat.format(new Date(`${month}-15T12:00:00Z`));
}

const oneDecimal = new Intl.NumberFormat('id-ID', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/**
 * One decimal, rounded down: 12.99 shows as "12,9". A figure then never reads better than it is,
 * which keeps the shown percentage consistent with the status colour that was decided on the
 * exact value.
 */
export function formatDecimal(value: number): string {
  if (!Number.isFinite(value)) throw new RangeError(`Not a number: ${value}`);
  return oneDecimal.format(Math.floor(value * 10 + 1e-9) / 10);
}

/** A percentage given as a number of percent: 85.67 becomes "85,6%". */
export function formatPct(pct: number): string {
  return `${formatDecimal(pct)}%`;
}

/** A whole number if it is whole, else one decimal: 12 -> "12", 2.5 -> "2,5". */
export function formatAmount(value: number): string {
  return Number.isInteger(value) ? formatNumber(value) : formatDecimal(value);
}
