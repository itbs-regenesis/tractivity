import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  businessDateOf,
  compactDate,
  daysInMonth,
  firstDayOf,
  isoWeekday,
  monthBounds,
  parseBusinessDate,
  parseYearMonth,
  previousMonth,
  startOfBusinessDate,
  weekStartOf,
  yearMonthOf,
} from '@/domain/dates';

const utc = (iso: string) => new Date(iso);

describe('business date (Asia/Jakarta)', () => {
  it('rolls over at 17:00 UTC, which is midnight in Jakarta', () => {
    expect(businessDateOf(utc('2026-10-08T16:59:59Z'))).toBe('2026-10-08');
    expect(businessDateOf(utc('2026-10-08T17:00:00Z'))).toBe('2026-10-09');
    expect(businessDateOf(utc('2026-10-09T00:00:00Z'))).toBe('2026-10-09');
  });

  it('puts the last second of a month in that month and the next second in the next', () => {
    // Month end across the UTC date boundary: 31 Oct 23:59:59 Jakarta is still 31 Oct UTC date
    expect(businessDateOf(utc('2026-10-31T16:59:59Z'))).toBe('2026-10-31');
    expect(yearMonthOf(utc('2026-10-31T16:59:59Z'))).toBe('2026-10');
    // 1 Nov 00:00:01 Jakarta is 31 Oct 17:00:01 UTC: the UTC date says October, Jakarta says November
    expect(businessDateOf(utc('2026-10-31T17:00:01Z'))).toBe('2026-11-01');
    expect(yearMonthOf(utc('2026-10-31T17:00:01Z'))).toBe('2026-11');
  });

  it('handles year end and leap day', () => {
    expect(yearMonthOf(utc('2026-12-31T17:00:00Z'))).toBe('2027-01');
    expect(businessDateOf(utc('2028-02-28T17:00:00Z'))).toBe('2028-02-29');
    expect(businessDateOf(utc('2028-02-29T17:00:00Z'))).toBe('2028-03-01');
    expect(businessDateOf(utc('2027-02-28T17:00:00Z'))).toBe('2027-03-01');
  });

  it('agrees with Intl for arbitrary instants (property)', () => {
    const reference = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    fc.assert(
      fc.property(
        fc.date({
          min: new Date('2000-01-01T00:00:00Z'),
          max: new Date('2100-01-01T00:00:00Z'),
          noInvalidDate: true,
        }),
        (instant) => {
          expect(businessDateOf(instant)).toBe(reference.format(instant));
        },
      ),
      { numRuns: 500 },
    );
  });

  it('rejects an invalid instant', () => {
    expect(() => businessDateOf(new Date('nope'))).toThrowError(RangeError);
  });
});

describe('parsing', () => {
  it('accepts real dates only', () => {
    expect(parseBusinessDate('2026-02-28')).toBe('2026-02-28');
    expect(parseBusinessDate('2028-02-29')).toBe('2028-02-29');
    for (const bad of [
      '2026-02-29',
      '2026-13-01',
      '2026-00-10',
      '26-01-01',
      '2026-1-1',
      '',
      'today',
    ]) {
      expect(() => parseBusinessDate(bad)).toThrowError(RangeError);
    }
  });

  it('accepts YYYY-MM only', () => {
    expect(parseYearMonth('2026-10')).toBe('2026-10');
    for (const bad of ['2026-13', '2026-00', '2026-1', '202610', '2026-10-01']) {
      expect(() => parseYearMonth(bad)).toThrowError(RangeError);
    }
  });
});

describe('month arithmetic', () => {
  it('knows the length of every month, including leap years', () => {
    expect(daysInMonth(parseYearMonth('2026-02'))).toBe(28);
    expect(daysInMonth(parseYearMonth('2028-02'))).toBe(29);
    expect(daysInMonth(parseYearMonth('2026-04'))).toBe(30);
    expect(daysInMonth(parseYearMonth('2026-10'))).toBe(31);
  });

  it('bounds a month as [start, end) in Jakarta time', () => {
    const { start, end } = monthBounds(parseYearMonth('2026-10'));
    expect(start.toISOString()).toBe('2026-09-30T17:00:00.000Z');
    expect(end.toISOString()).toBe('2026-10-31T17:00:00.000Z');
    // the instant just before the end is still October, the end itself is November
    expect(yearMonthOf(new Date(end.getTime() - 1))).toBe('2026-10');
    expect(yearMonthOf(end)).toBe('2026-11');
    expect(yearMonthOf(start)).toBe('2026-10');
    expect(yearMonthOf(new Date(start.getTime() - 1))).toBe('2026-09');
  });

  it('chains months without gaps or overlaps (property)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 2000, max: 2099 }), fc.integer({ min: 1, max: 12 }), (y, m) => {
        const month = parseYearMonth(`${y}-${String(m).padStart(2, '0')}`);
        const { start, end } = monthBounds(month);
        const next = yearMonthOf(end);
        expect(monthBounds(next).start.getTime()).toBe(end.getTime());
        expect(previousMonth(next)).toBe(month);
        expect(yearMonthOf(start)).toBe(month);
        const days = (end.getTime() - start.getTime()) / 86_400_000;
        expect(days).toBe(daysInMonth(month));
      }),
    );
  });

  it('crosses year boundaries when going back', () => {
    expect(previousMonth(parseYearMonth('2026-01'))).toBe('2025-12');
    expect(previousMonth(parseYearMonth('2026-03'))).toBe('2026-02');
  });

  it('gives the first day of a month', () => {
    expect(firstDayOf(parseYearMonth('2026-10'))).toBe('2026-10-01');
  });
});

describe('days and weeks (week starts Monday)', () => {
  it('adds days across month and year ends', () => {
    expect(addDays(parseBusinessDate('2026-10-31'), 1)).toBe('2026-11-01');
    expect(addDays(parseBusinessDate('2026-12-31'), 1)).toBe('2027-01-01');
    expect(addDays(parseBusinessDate('2026-03-01'), -1)).toBe('2026-02-28');
    expect(addDays(parseBusinessDate('2026-10-09'), 0)).toBe('2026-10-09');
    expect(() => addDays(parseBusinessDate('2026-10-09'), 0.5)).toThrowError(RangeError);
  });

  it('numbers weekdays Monday=1 to Sunday=7', () => {
    expect(isoWeekday(parseBusinessDate('2026-10-05'))).toBe(1); // Monday
    expect(isoWeekday(parseBusinessDate('2026-10-09'))).toBe(5); // Friday
    expect(isoWeekday(parseBusinessDate('2026-10-11'))).toBe(7); // Sunday
  });

  it('starts a week on Monday', () => {
    expect(weekStartOf(parseBusinessDate('2026-10-05'))).toBe('2026-10-05');
    expect(weekStartOf(parseBusinessDate('2026-10-11'))).toBe('2026-10-05');
    expect(weekStartOf(parseBusinessDate('2026-10-12'))).toBe('2026-10-12');
    expect(weekStartOf(parseBusinessDate('2026-01-01'))).toBe('2025-12-29');
  });

  it('start of a business date is midnight Jakarta and round trips', () => {
    const date = parseBusinessDate('2026-10-09');
    expect(startOfBusinessDate(date).toISOString()).toBe('2026-10-08T17:00:00.000Z');
    expect(businessDateOf(startOfBusinessDate(date))).toBe(date);
    expect(businessDateOf(new Date(startOfBusinessDate(date).getTime() - 1))).toBe('2026-10-08');
  });
});

describe('compactDate', () => {
  it('formats YYMMDD for receipt numbers', () => {
    expect(compactDate(parseBusinessDate('2026-10-09'))).toBe('261009');
    expect(compactDate(parseBusinessDate('2027-01-02'))).toBe('270102');
  });
});
