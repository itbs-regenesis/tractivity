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
