import { describe, expect, it } from 'vitest';
import {
  addDaysTo,
  addMonths,
  addMonthsTo,
  clampDate,
  daysInMonth,
  fullDate,
  longDate,
  monthGrid,
  monthTitle,
  parseDate,
  weekdayIndex,
} from '@/lib/calendar';

describe('calendar arithmetic', () => {
  it('knows the length of a month, leap years included', () => {
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2026, 11)).toBe(30);
    expect(daysInMonth(2026, 12)).toBe(31);
  });

  it('starts the week on Monday', () => {
    expect(weekdayIndex(2026, 11, 9)).toBe(0); // Monday 9 November 2026
    expect(weekdayIndex(2026, 11, 15)).toBe(6); // Sunday
    expect(fullDate('2026-11-09')).toBe('Senin, 9 November 2026');
  });

  it('reads real dates only', () => {
    expect(parseDate('2026-11-09')).toEqual({ year: 2026, month: 11, day: 9 });
    expect(parseDate('2026-11')).toEqual({ year: 2026, month: 11, day: 1 });
    expect(parseDate('2026-02-30')).toBeNull();
    expect(parseDate('2026-13-01')).toBeNull();
    expect(parseDate('hari ini')).toBeNull();
    expect(parseDate('')).toBeNull();
  });

  it('moves across month and year edges', () => {
    expect(addMonths({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(addMonths({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(addMonths({ year: 2026, month: 3 }, -15)).toEqual({ year: 2024, month: 12 });
    expect(addDaysTo('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysTo('2026-03-01', -1)).toBe('2026-02-28');
    expect(addMonthsTo('2026-01-31', 1)).toBe('2026-02-28'); // the last day, not an overflow
    expect(addMonthsTo('2026-03-15', -3)).toBe('2025-12-15');
  });

  it('draws six full weeks, Monday first, with the neighbours greyed in', () => {
    const grid = monthGrid(2026, 11);
    expect(grid).toHaveLength(6);
    expect(grid.every((row) => row.length === 7)).toBe(true);
    // 1 November 2026 is a Sunday, so the first row starts on Monday 26 October
    expect(grid[0]?.[0]).toMatchObject({ ymd: '2026-10-26', inMonth: false });
    expect(grid[0]?.[6]).toMatchObject({ ymd: '2026-11-01', inMonth: true });
    const inMonth = grid.flat().filter((c) => c.inMonth);
    expect(inMonth).toHaveLength(30);
    expect(inMonth[0]?.ymd).toBe('2026-11-01');
    expect(inMonth.at(-1)?.ymd).toBe('2026-11-30');
  });

  it('a month that starts on Monday has no days before it', () => {
    const grid = monthGrid(2026, 6); // 1 June 2026 is a Monday
    expect(grid[0]?.[0]).toMatchObject({ ymd: '2026-06-01', inMonth: true });
  });

  it('keeps a day inside the allowed range', () => {
    expect(clampDate('2026-11-09', '2026-11-10', '2026-11-30')).toBe('2026-11-10');
    expect(clampDate('2026-12-09', '2026-11-10', '2026-11-30')).toBe('2026-11-30');
    expect(clampDate('2026-11-20', '2026-11-10', '2026-11-30')).toBe('2026-11-20');
    expect(clampDate('2026-11-20')).toBe('2026-11-20');
  });

  it('writes dates in Indonesian', () => {
    expect(longDate('2026-08-17')).toBe('17 Agustus 2026');
    expect(monthTitle(2026, 11)).toBe('November 2026');
  });
});
