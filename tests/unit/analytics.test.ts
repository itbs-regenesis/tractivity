import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  averageBasket,
  coverBelow,
  daysOfCoverTenths,
  discountRatioBps,
  previousRange,
  restockSuggestion,
  sellThroughBps,
} from '../../src/domain/analytics';

describe('definitions of 4.10', () => {
  it('average basket is net revenue over orders, half up', () => {
    expect(averageBasket(1_000_000, 4)).toBe(250_000);
    expect(averageBasket(100, 3)).toBe(33);
    expect(averageBasket(101, 2)).toBe(51);
    expect(averageBasket(500, 0)).toBe(0);
  });

  it('discount ratio is discount over gross in basis points', () => {
    expect(discountRatioBps(50_000, 500_000)).toBe(1_000);
    expect(discountRatioBps(1, 3)).toBe(3_333);
    expect(discountRatioBps(0, 0)).toBe(0);
  });

  it('sell-through is units over units plus what is left', () => {
    expect(sellThroughBps(30, 70)).toBe(3_000);
    expect(sellThroughBps(0, 0)).toBe(0);
    expect(sellThroughBps(5, 0)).toBe(10_000);
  });

  it('days of cover is infinite without sales and exact otherwise', () => {
    expect(daysOfCoverTenths(10, 0)).toBeNull();
    // 28 units in 14 days = 2 a day; 10 on hand covers 5 days
    expect(daysOfCoverTenths(10, 28)).toBe(50);
    expect(coverBelow(5, 28, 3)).toBe(true); // 5 / 2 = 2.5 days is below 3
  });

  it('cover below a threshold is decided exactly at the boundary', () => {
    // 2 a day: 6 on hand is exactly 3 days, not below
    expect(coverBelow(6, 28, 3)).toBe(false);
    expect(coverBelow(5, 28, 3)).toBe(true);
    expect(coverBelow(0, 0, 3)).toBe(false);
  });
});

describe('restock suggestion', () => {
  const base = { lowStockThreshold: 2, coverThresholdDays: 3 };

  it('is not suggested when stock and cover are fine', () => {
    expect(restockSuggestion({ ...base, onHand: 10, unitsInWindow: 14 })).toBeNull();
  });

  it('brings cover to 10 days, at least 1', () => {
    // 28 units in 14 days = 2 a day, 10 days = 20 units; on hand 4 (2 days of cover)
    expect(restockSuggestion({ ...base, onHand: 4, unitsInWindow: 28 })).toBe(16);
    // low stock with no sales: still at least 1
    expect(restockSuggestion({ ...base, onHand: 1, unitsInWindow: 0 })).toBe(1);
    expect(restockSuggestion({ ...base, onHand: 0, unitsInWindow: 0 })).toBe(1);
  });

  it('is triggered by the low stock threshold alone, at the boundary', () => {
    expect(restockSuggestion({ ...base, onHand: 2, unitsInWindow: 0 })).not.toBeNull();
    expect(restockSuggestion({ ...base, onHand: 3, unitsInWindow: 0 })).toBeNull();
  });

  it('always suggests enough to leave the stock at or above 10 days', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 50 }),
        fc.integer({ min: 0, max: 400 }),
        (onHand, units) => {
          const qty = restockSuggestion({ ...base, onHand, unitsInWindow: units });
          if (qty === null) return;
          expect(qty).toBeGreaterThanOrEqual(1);
          expect((onHand + qty) * 14).toBeGreaterThanOrEqual(10 * units);
        },
      ),
    );
  });
});

describe('previousRange', () => {
  it('is the equal period just before', () => {
    expect(previousRange({ from: '2026-10-08', to: '2026-10-14' })).toEqual({
      from: '2026-10-01',
      to: '2026-10-07',
    });
    expect(previousRange({ from: '2026-10-01', to: '2026-10-01' })).toEqual({
      from: '2026-09-30',
      to: '2026-09-30',
    });
  });
});
