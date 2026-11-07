import { describe, expect, it } from 'vitest';
import {
  buildFunnel,
  daysBetween,
  isLowStock,
  rate,
  stockWatchStatus,
  trafficProblem,
} from '@/domain/field';

describe('trafficProblem', () => {
  it('accepts numbers that add up', () => {
    expect(trafficProblem({ visitors: 40, approached: 25, browsing: 10 })).toBeNull();
    expect(trafficProblem({ visitors: 0, approached: 0, browsing: 0 })).toBeNull();
  });

  it('refuses more approached or looking than visitors', () => {
    expect(trafficProblem({ visitors: 10, approached: 11, browsing: 2 })).toBe(
      'approached_over_visitors',
    );
    expect(trafficProblem({ visitors: 10, approached: 5, browsing: 12 })).toBe(
      'browsing_over_visitors',
    );
  });
});

describe('rate', () => {
  it('is a percentage with one decimal and null without a base', () => {
    expect(rate(1, 3)).toBe(33.3);
    expect(rate(2, 3)).toBe(66.7);
    expect(rate(0, 5)).toBe(0);
    expect(rate(3, 0)).toBeNull();
  });
});

describe('buildFunnel', () => {
  it('adds the days that have numbers and reports the days that have none', () => {
    const funnel = buildFunnel([
      {
        current: { visitors: 100, approached: 40, browsing: 20, storeUriageTransactions: 9 },
        uriageTransactions: 8,
      },
      {
        current: { visitors: 50, approached: 20, browsing: 5, storeUriageTransactions: null },
        uriageTransactions: 2,
      },
      { current: null, uriageTransactions: 6 },
    ]);
    expect(funnel).toMatchObject({
      visitors: 150,
      approached: 60,
      browsing: 25,
      bought: 10,
      approachRate: 40,
      browsingRate: 16.7,
      buyingRate: 6.7,
      daysReported: 2,
      daysMissing: 1,
    });
  });

  it('is all zero and without rates for no days', () => {
    expect(buildFunnel([])).toMatchObject({
      visitors: 0,
      bought: 0,
      approachRate: null,
      daysReported: 0,
      daysMissing: 0,
    });
  });
});

describe('stock watch', () => {
  it('a restock advice wins over everything', () => {
    expect(stockWatchStatus({ restockAdvised: true, lowCount: 0 }, 40, 14)).toBe('RESTOCK');
  });
  it('low products come before an old count', () => {
    expect(stockWatchStatus({ restockAdvised: false, lowCount: 2 }, 40, 14)).toBe('LOW');
  });
  it('an old count with nothing low is stale, a fresh one is fine, none is none', () => {
    expect(stockWatchStatus({ restockAdvised: false, lowCount: 0 }, 15, 14)).toBe('STALE');
    expect(stockWatchStatus({ restockAdvised: false, lowCount: 0 }, 14, 14)).toBe('OK');
    expect(stockWatchStatus(null, null, 14)).toBe('NONE');
  });
  it('low means at or below the level', () => {
    expect(isLowStock(3, 3)).toBe(true);
    expect(isLowStock(4, 3)).toBe(false);
    expect(isLowStock(0, 0)).toBe(true);
  });
  it('counts whole days between business dates', () => {
    expect(daysBetween('2026-11-01', '2026-11-06')).toBe(5);
    expect(daysBetween('2026-11-06', '2026-11-01')).toBe(0);
  });
});
