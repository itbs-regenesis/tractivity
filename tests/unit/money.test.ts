import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isAppError } from '@/domain/errors';
import {
  addRupiah,
  allocateLargestRemainder,
  clampDiscount,
  parsePercent,
  percentOf,
  roundDivHalfUp,
  rupiah,
} from '@/domain/money';

const MAX_AMOUNT = 5_000_000_000_000; // 5e12 rupiah, far above any real basket or period total

describe('rupiah', () => {
  it('accepts safe integers and rejects fractions, NaN and infinities', () => {
    expect(rupiah(1_250_000)).toBe(1_250_000);
    expect(rupiah(0)).toBe(0);
    for (const bad of [0.5, 0.1 + 0.2, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
      expect(() => rupiah(bad)).toThrowError();
    }
    try {
      rupiah(1.5);
    } catch (error) {
      expect(isAppError(error, 'INVALID_AMOUNT')).toBe(true);
    }
  });

  it('adds exactly', () => {
    expect(addRupiah(85_000, 120_000, 5_000)).toBe(210_000);
    expect(() => addRupiah(1, 0.5)).toThrowError();
    expect(() => addRupiah(Number.MAX_SAFE_INTEGER, 1)).toThrowError();
  });
});

describe('roundDivHalfUp', () => {
  it('rounds ties up', () => {
    expect(roundDivHalfUp(1, 2)).toBe(1); // 0.5
    expect(roundDivHalfUp(3, 2)).toBe(2); // 1.5
    expect(roundDivHalfUp(5, 2)).toBe(3); // 2.5
    expect(roundDivHalfUp(1, 3)).toBe(0); // 0.33
    expect(roundDivHalfUp(2, 3)).toBe(1); // 0.67
    expect(roundDivHalfUp(0, 7)).toBe(0);
  });

  it('rejects negative numerators and non positive denominators', () => {
    expect(() => roundDivHalfUp(-1, 2)).toThrowError();
    expect(() => roundDivHalfUp(1, 0)).toThrowError();
  });

  it('always returns the nearest integer, with exact ties going up (property)', () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 10n ** 15n }),
        fc.bigInt({ min: 1n, max: 10n ** 7n }),
        (n, d) => {
          const q = BigInt(roundDivHalfUp(n, d));
          // |n/d - q| <= 1/2, and the tie n/d = q - 1/2 resolves upward
          expect(2n * n >= 2n * q * d - d).toBe(true);
          expect(2n * n < 2n * q * d + d).toBe(true);
        },
      ),
    );
  });
});

describe('parsePercent', () => {
  it.each([
    ['0', 0],
    ['10', 1000],
    ['10.0', 1000],
    ['12.5', 1250],
    ['12.50', 1250],
    ['0.05', 5],
    ['100', 10_000],
    ['999.99', 99_999],
  ])('%s -> %i basis points', (text, bps) => {
    expect(parsePercent(text)).toBe(bps);
  });

  it.each(['', 'abc', '-1', '1e2', '12.345', '1000', '.5', '5.', '1,5', ' '])(
    'rejects %j',
    (text) => {
      expect(() => parsePercent(text)).toThrowError();
    },
  );
});

describe('percentOf', () => {
  it('matches the worked examples from the business rules', () => {
    expect(percentOf(85_000, parsePercent('10'))).toBe(8_500);
    expect(percentOf(99_990, parsePercent('12.5'))).toBe(12_499); // 12,498.75 -> up
    expect(percentOf(5, parsePercent('10'))).toBe(1); // 0.5 -> up
    expect(percentOf(4, parsePercent('10'))).toBe(0); // 0.4 -> down
    expect(percentOf(1_000_000, parsePercent('100'))).toBe(1_000_000);
    expect(percentOf(1_000_000, 0)).toBe(0);
  });

  it('is exact for large amounts that would lose precision as floats', () => {
    // 9_007_199_254_740_000 * 0.15 is not exactly representable as a float product
    expect(percentOf(9_007_199_254_740_000, 1500)).toBe(1_351_079_888_211_000);
  });

  it('never exceeds the amount up to 100 percent and is monotonic (property)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: MAX_AMOUNT }),
        fc.integer({ min: 0, max: MAX_AMOUNT }),
        fc.integer({ min: 0, max: 10_000 }),
        (a, b, bps) => {
          const [lo, hi] = a <= b ? [a, b] : [b, a];
          expect(percentOf(lo, bps)).toBeLessThanOrEqual(lo);
          expect(percentOf(lo, bps)).toBeLessThanOrEqual(percentOf(hi, bps));
        },
      ),
    );
  });
});

describe('clampDiscount', () => {
  it('keeps a discount between zero and the subtotal', () => {
    expect(clampDiscount(500, 1_000)).toBe(500);
    expect(clampDiscount(1_500, 1_000)).toBe(1_000);
    expect(clampDiscount(-50, 1_000)).toBe(0);
    expect(clampDiscount(0, 0)).toBe(0);
  });
});

describe('allocateLargestRemainder', () => {
  it('gives the extra rupiah to the lowest index on a tie', () => {
    expect(allocateLargestRemainder(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocateLargestRemainder(10, [1, 1, 1])).toEqual([4, 3, 3]);
  });

  it('gives the extra rupiah to the largest remainder first', () => {
    // 10 * [7, 2, 1] / 10 = 7, 2, 1 exactly
    expect(allocateLargestRemainder(10, [7, 2, 1])).toEqual([7, 2, 1]);
    // 5 * [3, 3, 4] / 10 = 1.5, 1.5, 2.0 -> base 1,1,2 leftover 1 -> index 0 (tie, lower index)
    expect(allocateLargestRemainder(5, [3, 3, 4])).toEqual([2, 1, 2]);
    // 7 * [1, 2] / 3 = 2.33, 4.67 -> base 2,4 leftover 1 -> largest remainder is index 1
    expect(allocateLargestRemainder(7, [1, 2])).toEqual([2, 5]);
  });

  it('handles zeros and empty input', () => {
    expect(allocateLargestRemainder(0, [5, 5])).toEqual([0, 0]);
    expect(allocateLargestRemainder(0, [0, 0])).toEqual([0, 0]);
    expect(allocateLargestRemainder(0, [])).toEqual([]);
    expect(allocateLargestRemainder(9, [0, 3])).toEqual([0, 9]);
    expect(() => allocateLargestRemainder(5, [])).toThrowError();
    expect(() => allocateLargestRemainder(5, [0, 0])).toThrowError();
    expect(() => allocateLargestRemainder(5, [-1, 2])).toThrowError();
  });

  it('always sums exactly to the total and is deterministic (property)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000_000 }),
        fc.array(fc.integer({ min: 0, max: 5_000_000 }), { minLength: 1, maxLength: 40 }),
        (total, weights) => {
          fc.pre(weights.some((w) => w > 0));
          const result = allocateLargestRemainder(total, weights);
          expect(result.reduce((a, b) => a + b, 0)).toBe(total);
          expect(result.every((part) => Number.isSafeInteger(part) && part >= 0)).toBe(true);
          expect(allocateLargestRemainder(total, weights)).toEqual(result);
          // a line with zero weight never receives anything
          weights.forEach((w, i) => {
            if (w === 0) expect(result[i]).toBe(0);
          });
        },
      ),
    );
  });

  it('stays within one rupiah of the exact proportional share (property)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100_000_000 }),
        fc.array(fc.integer({ min: 1, max: 1_000_000 }), { minLength: 1, maxLength: 30 }),
        (total, weights) => {
          const result = allocateLargestRemainder(total, weights);
          const sum = weights.reduce((a, b) => a + b, 0);
          result.forEach((part, i) => {
            const exact = (total * (weights[i] ?? 0)) / sum;
            expect(Math.abs(part - exact)).toBeLessThan(1);
          });
        },
      ),
    );
  });

  it('never gives a line more than its own weight when total <= sum of weights (property)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 500_000 }), { minLength: 1, maxLength: 30 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (weights, fraction) => {
          const sum = weights.reduce((a, b) => a + b, 0);
          fc.pre(sum > 0);
          const total = Math.min(sum, Math.floor(sum * fraction));
          const result = allocateLargestRemainder(total, weights);
          result.forEach((part, i) => {
            expect(part).toBeLessThanOrEqual(weights[i] ?? 0);
          });
        },
      ),
    );
  });
});
