import { describe, expect, it } from 'vitest';
import { formatNumber, formatRupiah } from '@/lib/format';
import { errorMessage } from '@/lib/i18n/errors';

describe('formatRupiah', () => {
  it('uses the Indonesian format from the business rules', () => {
    expect(formatRupiah(1_250_000)).toBe('Rp 1.250.000');
    expect(formatRupiah(85_000)).toBe('Rp 85.000');
    expect(formatRupiah(520_000)).toBe('Rp 520.000');
    expect(formatRupiah(0)).toBe('Rp 0');
    expect(formatRupiah(999)).toBe('Rp 999');
    expect(formatRupiah(1_000_000_000)).toBe('Rp 1.000.000.000');
  });

  it('shows a refund as a negative amount', () => {
    expect(formatRupiah(-15_000)).toMatch(/^-Rp 15\.000$/);
  });

  it('contains no no-break space and rejects fractions', () => {
    expect(formatRupiah(1000)).not.toContain('\u00a0');
    expect(() => formatRupiah(10.5)).toThrowError(RangeError);
    expect(() => formatRupiah(Number.NaN)).toThrowError(RangeError);
  });
});

describe('formatNumber', () => {
  it('groups thousands with a dot', () => {
    expect(formatNumber(1250)).toBe('1.250');
    expect(formatNumber(12)).toBe('12');
    expect(formatNumber(1_000_000)).toBe('1.000.000');
    expect(() => formatNumber(1.5)).toThrowError(RangeError);
  });
});

describe('errorMessage', () => {
  it('fills placeholders from the error details', () => {
    expect(errorMessage('STOCK_INSUFFICIENT', { available: 2, requested: 3 })).toBe(
      'Stok tidak cukup: tersisa 2',
    );
  });

  it('leaves a placeholder visible when the detail is missing instead of printing undefined', () => {
    expect(errorMessage('STOCK_INSUFFICIENT')).toBe('Stok tidak cukup: tersisa {available}');
  });

  it('has a message for every other code', () => {
    expect(errorMessage('INVALID_MOVEMENT')).not.toBe('');
    expect(errorMessage('INVALID_AMOUNT')).not.toBe('');
  });
});

import { formatDate, formatDateTime } from '@/lib/format';

describe('formatDateTime and formatDate', () => {
  it('always show Asia/Jakarta time, whatever the machine zone is', () => {
    // 16:59Z is 23:59 in Jakarta; 17:00Z is already the next day there
    expect(formatDateTime(new Date('2026-10-09T16:59:00Z'))).toMatch(/^9 Okt 2026.*23[.:]59$/);
    expect(formatDateTime(new Date('2026-10-09T17:00:00Z'))).toMatch(/^10 Okt 2026.*00[.:]00$/);
    expect(formatDate(new Date('2026-12-31T17:00:00Z'))).toBe('1 Jan 2027');
  });
});
