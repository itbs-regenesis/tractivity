import { type BusinessDate, compactDate } from './dates';

/** {OUTLET_CODE}-{YYMMDD}-{NNNN}. The sequence is per outlet per business day. */
export function formatReceiptNo(outletCode: string, date: BusinessDate, sequence: number): string {
  if (!/^[A-Z0-9][A-Z0-9-]{1,19}$/.test(outletCode)) {
    throw new RangeError(`Invalid outlet code: ${outletCode}`);
  }
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new RangeError(`Invalid receipt sequence: ${sequence}`);
  }
  return `${outletCode}-${compactDate(date)}-${String(sequence).padStart(4, '0')}`;
}
