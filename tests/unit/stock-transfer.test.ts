import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type StockPoint, suggestTransfers, wantedLevel } from '@/domain/stock-transfer';

const point = (id: string, qty: number, sold14 = 0): StockPoint => ({
  outletId: id,
  outletName: id.toUpperCase(),
  qty,
  sold14,
});

describe('suggestTransfers', () => {
  it('moves stock from a store with plenty to a store that ran out', () => {
    const hints = suggestTransfers([point('a', 0, 6), point('b', 40, 2)], 3);
    expect(hints).toEqual([
      { fromOutletId: 'b', fromOutletName: 'B', toOutletId: 'a', toOutletName: 'A', qty: 6 },
    ]);
  });

  it('keeps what the donor still needs: twice the low level or two weeks of its own sales', () => {
    expect(wantedLevel({ sold14: 0 }, 3)).toBe(6);
    expect(wantedLevel({ sold14: 20 }, 3)).toBe(20);
    // donor holds 24, sells 20 in two weeks: only 4 are spare
    const hints = suggestTransfers([point('a', 0, 10), point('b', 24, 20)], 3);
    expect(hints.map((h) => h.qty)).toEqual([4]);
  });

  it('serves the emptiest store first and draws on the biggest surplus first', () => {
    const hints = suggestTransfers(
      [point('empty', 0, 4), point('low', 2, 4), point('big', 50, 0), point('mid', 20, 0)],
      3,
    );
    expect(hints[0]?.toOutletId).toBe('empty');
    expect(hints[0]?.fromOutletId).toBe('big');
  });

  it('suggests nothing when nobody is short or nobody has a surplus', () => {
    expect(suggestTransfers([point('a', 10), point('b', 12)], 3)).toEqual([]);
    expect(suggestTransfers([point('a', 0), point('b', 5)], 3)).toEqual([]);
  });

  it('never moves more than a donor has spare or a target needs, and never to itself', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            qty: fc.integer({ min: 0, max: 200 }),
            sold14: fc.integer({ min: 0, max: 80 }),
          }),
          { minLength: 1, maxLength: 12 },
        ),
        fc.integer({ min: 1, max: 10 }),
        (rows, low) => {
          const points = rows.map((r, i) => point(`s${i}`, r.qty, r.sold14));
          const hints = suggestTransfers(points, low);
          const out = new Map<string, number>();
          const into = new Map<string, number>();
          for (const hint of hints) {
            expect(hint.fromOutletId).not.toBe(hint.toOutletId);
            expect(hint.qty).toBeGreaterThan(0);
            out.set(hint.fromOutletId, (out.get(hint.fromOutletId) ?? 0) + hint.qty);
            into.set(hint.toOutletId, (into.get(hint.toOutletId) ?? 0) + hint.qty);
          }
          for (const p of points) {
            expect(out.get(p.outletId) ?? 0).toBeLessThanOrEqual(
              Math.max(0, p.qty - wantedLevel(p, low)),
            );
            expect(into.get(p.outletId) ?? 0).toBeLessThanOrEqual(
              Math.max(0, wantedLevel(p, low) - p.qty),
            );
          }
        },
      ),
    );
  });
});
