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
