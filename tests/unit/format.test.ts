import { describe, expect, it } from 'vitest';
import { ERROR_CODES } from '@/domain/errors';
import {
  formatAmount,
  formatBusinessDate,
  formatDecimal,
  formatMonth,
  formatNumber,
  formatPct,
  formatRupiah,
} from '@/lib/format';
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
    expect(errorMessage('ACCOUNT_LOCKED', { retryAfterMinutes: 4 })).toBe(
      'Terlalu banyak percobaan masuk. Coba lagi dalam 4 menit.',
    );
    expect(errorMessage('FILE_TOO_LARGE', { maxMb: 5 })).toBe(
      'Berkas terlalu besar. Maksimal 5 MB.',
    );
  });

  it('leaves a placeholder visible when the detail is missing instead of printing undefined', () => {
    expect(errorMessage('FILE_TOO_LARGE')).toBe('Berkas terlalu besar. Maksimal {maxMb} MB.');
  });

  it('has a message for every code', () => {
    for (const code of ERROR_CODES) expect(errorMessage(code)).not.toBe('');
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

describe('decimals, percentages and business dates', () => {
  it('rounds down to one decimal so a figure never looks better than it is', () => {
    expect(formatDecimal(12.99)).toBe('12,9');
    expect(formatDecimal(70)).toBe('70,0');
    expect(formatPct(99.96)).toBe('99,9%');
    expect(formatPct(100)).toBe('100,0%');
    expect(formatPct(85.67)).toBe('85,6%');
  });

  it('shows whole amounts without a decimal and others with one', () => {
    expect(formatAmount(12)).toBe('12');
    expect(formatAmount(1250)).toBe('1.250');
    expect(formatAmount(2.5)).toBe('2,5');
  });

  it('formats business dates and months in Indonesian', () => {
    expect(formatBusinessDate('2026-10-26')).toBe('Sen, 26 Okt 2026');
    expect(formatBusinessDate('2026-10-26', 'short')).toBe('26 Okt');
    expect(formatMonth('2026-10')).toBe('Oktober 2026');
  });
});
