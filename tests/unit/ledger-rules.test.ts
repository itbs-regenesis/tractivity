import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseBusinessDate } from '@/domain/dates';
import { isAppError } from '@/domain/errors';
import {
  applyDelta,
  assertValidMovement,
  comparePositions,
  MOVEMENT_DIRECTION,
  MOVEMENT_TYPES,
  type MovementInput,
  type MovementType,
  positionKey,
} from '@/domain/ledger';
import { formatReceiptNo } from '@/domain/receipt';

function movement(
  type: MovementType,
  qtyDelta: number,
  extra: Partial<MovementInput> = {},
): MovementInput {
  return {
    outletId: 'o1',
    productId: 'p1',
    type,
    qtyDelta,
    refType: 'direct_entry',
    createdBy: 'u1',
    ...extra,
  };
}

describe('assertValidMovement', () => {
  it('rejects a zero or fractional delta for every type', () => {
    for (const type of MOVEMENT_TYPES) {
      expect(() => assertValidMovement(movement(type, 0, { reason: 'x' }))).toThrowError();
      expect(() => assertValidMovement(movement(type, 1.5, { reason: 'x' }))).toThrowError();
    }
  });

  it('enforces the direction of each type', () => {
    for (const type of MOVEMENT_TYPES) {
      const direction = MOVEMENT_DIRECTION[type];
      const extra = { reason: 'hitung ulang' };
      if (direction === 'in') {
        expect(() => assertValidMovement(movement(type, 3, extra))).not.toThrow();
        expect(() => assertValidMovement(movement(type, -3, extra))).toThrowError();
      } else if (direction === 'out') {
        expect(() => assertValidMovement(movement(type, -3, extra))).not.toThrow();
        expect(() => assertValidMovement(movement(type, 3, extra))).toThrowError();
      } else {
        expect(() => assertValidMovement(movement(type, 3, extra))).not.toThrow();
        expect(() => assertValidMovement(movement(type, -3, extra))).not.toThrow();
      }
    }
  });

  it('requires a reason for an adjustment only', () => {
    expect(() => assertValidMovement(movement('adjustment', -1))).toThrowError();
    expect(() => assertValidMovement(movement('adjustment', -1, { reason: '   ' }))).toThrowError();
    expect(() =>
      assertValidMovement(movement('adjustment', -1, { reason: 'rusak' })),
    ).not.toThrow();
    expect(() => assertValidMovement(movement('sale', -1))).not.toThrow();
  });

  it('uses the INVALID_MOVEMENT code', () => {
    try {
      assertValidMovement(movement('sale', 2));
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(isAppError(error, 'INVALID_MOVEMENT')).toBe(true);
    }
  });
});

describe('applyDelta', () => {
  it('adds and subtracts', () => {
    expect(applyDelta(6, -2)).toBe(4);
    expect(applyDelta(0, 6)).toBe(6);
    expect(applyDelta(1, -1)).toBe(0);
  });

  it('refuses to go below zero and reports what is left', () => {
    try {
      applyDelta(2, -3);
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(isAppError(error, 'STOCK_INSUFFICIENT')).toBe(true);
      expect((error as { details: unknown }).details).toEqual({ available: 2, requested: 3 });
    }
  });

  it('matches a plain model for any sequence of valid movements (property)', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.integer({ min: -8, max: 8 }).filter((n) => n !== 0),
          { maxLength: 60 },
        ),
        (deltas) => {
          let onHand = 0;
          let ledgerSum = 0;
          for (const delta of deltas) {
            const predictedOk = onHand + delta >= 0;
            if (predictedOk) {
              onHand = applyDelta(onHand, delta);
              ledgerSum += delta;
            } else {
              expect(() => applyDelta(onHand, delta)).toThrowError();
            }
            expect(onHand).toBeGreaterThanOrEqual(0);
            expect(onHand).toBe(ledgerSum);
          }
        },
      ),
    );
  });
});

describe('positionKey', () => {
  it('is stable and distinguishes outlet from product', () => {
    expect(positionKey('o1', 'p1')).toBe(positionKey('o1', 'p1'));
    expect(positionKey('o1', 'p2')).not.toBe(positionKey('o2', 'p1'));
  });
});

describe('comparePositions', () => {
  it('orders by outlet then product, giving every transaction the same lock order', () => {
    const positions = [
      { outletId: 'b', productId: '2' },
      { outletId: 'a', productId: '9' },
      { outletId: 'b', productId: '1' },
      { outletId: 'a', productId: '3' },
    ];
    expect([...positions].sort(comparePositions)).toEqual([
      { outletId: 'a', productId: '3' },
      { outletId: 'a', productId: '9' },
      { outletId: 'b', productId: '1' },
      { outletId: 'b', productId: '2' },
    ]);
    expect(comparePositions(positions[0] as never, positions[0] as never)).toBe(0);
  });
});

describe('formatReceiptNo', () => {
  const date = parseBusinessDate('2026-10-09');

  it('formats {OUTLET_CODE}-{YYMMDD}-{NNNN}', () => {
    expect(formatReceiptNo('GRD-PIK', date, 1)).toBe('GRD-PIK-261009-0001');
    expect(formatReceiptNo('GRD-PIK', date, 42)).toBe('GRD-PIK-261009-0042');
    expect(formatReceiptNo('GRD-PIK', date, 12345)).toBe('GRD-PIK-261009-12345');
  });

  it('rejects bad codes and sequences', () => {
    expect(() => formatReceiptNo('grd pik', date, 1)).toThrowError(RangeError);
    expect(() => formatReceiptNo('', date, 1)).toThrowError(RangeError);
    expect(() => formatReceiptNo('GRD-PIK', date, 0)).toThrowError(RangeError);
    expect(() => formatReceiptNo('GRD-PIK', date, 1.5)).toThrowError(RangeError);
  });
});
