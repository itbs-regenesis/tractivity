import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { cumulativeRefund, refundFor } from '../../src/domain/returns';

describe('refunds on returned units', () => {
  it('splits an uneven line total with no rupiah lost', () => {
    // 3 units paid 2.900 in total: 967 + 966 + 967
    expect(refundFor(2_900, 3, 0, 1)).toBe(967);
    expect(refundFor(2_900, 3, 1, 1)).toBe(966);
    expect(refundFor(2_900, 3, 2, 1)).toBe(967);
    expect(refundFor(2_900, 3, 0, 3)).toBe(2_900);
  });

  it('refunds the exact total when every unit comes back, in any split', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5_000_000 }),
        fc.integer({ min: 1, max: 40 }),
        fc.array(fc.integer({ min: 1, max: 5 }), { minLength: 1, maxLength: 40 }),
        (total, qty, chunks) => {
          let returned = 0;
          let refunded = 0;
          for (const chunk of chunks) {
            const units = Math.min(chunk, qty - returned);
            if (units < 1) break;
            refunded += refundFor(total, qty, returned, units);
            returned += units;
          }
          if (returned < qty) refunded += refundFor(total, qty, returned, qty - returned);
          expect(refunded).toBe(total);
        },
      ),
    );
  });

  it('never refunds more than the line paid, and never a negative amount', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.integer({ min: 1, max: 20 }),
        fc.nat(20),
        (total, qty, units) => {
          const k = Math.min(units, qty);
          const refund = cumulativeRefund(total, qty, k);
          expect(refund).toBeGreaterThanOrEqual(0);
          expect(refund).toBeLessThanOrEqual(total);
        },
      ),
    );
  });

  it('refuses more units than the line has', () => {
    expect(() => cumulativeRefund(1_000, 2, 3)).toThrow();
    expect(() => cumulativeRefund(1_000, 0, 0)).toThrow();
  });
});
