import { describe, expect, it } from 'vitest';
import { type SaleLineRow, summarizeDa, weeksOf } from '@/domain/da-analytics';
import type { BusinessDate } from '@/domain/dates';
import { parseBusinessDate as d } from '@/domain/dates';
import { checkEvent } from '@/domain/events';
import { actualFor } from '@/domain/kpi/engine';

const line = (over: Partial<SaleLineRow>): SaleLineRow => ({
  saleId: 's1',
  businessDate: '2026-12-01',
  serverTime: '2026-12-01T05:00:00.000Z',
  outletId: 'o1',
  outletName: 'Toko A',
  productId: 'p1',
  productName: 'Produk 1',
  qty: 1,
  priceIdr: 100_000,
  voided: false,
  ...over,
});

describe('DA figures', () => {
  const figures = summarizeDa(
    [
      line({ qty: 2 }),
      line({ productId: 'p2', productName: 'Produk 2', qty: 1, priceIdr: 250_000 }),
      line({ saleId: 's2', outletId: 'o2', outletName: 'Toko B', qty: 5, voided: true }),
      line({ saleId: 's3', businessDate: '2026-12-02', productId: 'p3', priceIdr: null, qty: 4 }),
    ],
    [
      { businessDate: '2026-12-01', outletId: 'o1', outletName: 'Toko A' },
      { businessDate: '2026-12-02', outletId: 'o1', outletName: 'Toko A' },
      { businessDate: '2026-12-03', outletId: 'o2', outletName: 'Toko B' },
    ],
  );

  it('values units at their price, leaves voided sales out of every total and keeps them in the log', () => {
    expect(figures.totals).toEqual({
      valueIdr: 450_000,
      units: 7,
      transactions: 2,
      activeDays: 3,
      valuePerTransaction: 225_000,
    });
    expect(figures.log).toHaveLength(3);
    expect(figures.log.find((s) => s.saleId === 's2')?.voided).toBe(true);
    expect(figures.unpricedUnits).toBe(4);
  });

  it('ranks products by units and stores by value, with the work days of each store', () => {
    expect(figures.products.map((p) => p.productId)).toEqual(['p3', 'p1', 'p2']);
    expect(figures.stores).toMatchObject([
      { outletId: 'o1', valueIdr: 450_000, activeDays: 2, transactions: 2 },
      { outletId: 'o2', valueIdr: 0, activeDays: 1, units: 0 },
    ]);
  });
});

describe('the nominal metric', () => {
  it('adds up rupiah values of the window and outlet', () => {
    const facts = {
      units: [
        {
          date: d('2026-12-01'),
          baId: 'a',
          outletId: 'o1',
          productId: 'p',
          productRange: 'R',
          qty: 2,
          value: 500,
        },
        {
          date: d('2026-12-09'),
          baId: 'a',
          outletId: 'o2',
          productId: 'p',
          productRange: 'R',
          qty: 1,
          value: 300,
        },
        {
          date: d('2026-11-30'),
          baId: 'a',
          outletId: 'o1',
          productId: 'p',
          productRange: 'R',
          qty: 1,
          value: 900,
        },
        {
          date: d('2026-12-01'),
          baId: 'b',
          outletId: 'o1',
          productId: 'p',
          productRange: 'R',
          qty: 1,
          value: 700,
        },
      ],
      transactions: [],
      shifts: [],
      nonWorking: [],
    };
    const query = {
      kpi: { metric: 'nominal_transaksi' as const, productId: null, productRange: null },
      baId: 'a',
      window: { start: d('2026-12-01'), end: d('2026-12-31') },
    };
    expect(actualFor(facts, { ...query, outletId: null })).toBe(800);
    expect(actualFor(facts, { ...query, outletId: 'o2' })).toBe(300);
  });
});

describe('the rules of an event', () => {
  const base = {
    startDate: '2026-12-11',
    endDate: '2026-12-11',
    promoTypes: ['BUNDLING' as const],
    otherPromo: null,
    discounts: [],
  };

  it('refuses dates out of order, an unnamed "Lainnya" and a discount without every product', () => {
    expect(checkEvent(base, ['p1'])).toBeNull();
    expect(checkEvent({ ...base, endDate: '2026-12-10' }, [])?.problem).toBe('end_before_start');
    expect(checkEvent({ ...base, endDate: '2027-03-01' }, [])?.problem).toBe('too_long');
    expect(checkEvent({ ...base, promoTypes: ['LAINNYA'], otherPromo: '  ' }, [])?.problem).toBe(
      'other_name_required',
    );
    const discount = { ...base, promoTypes: ['DISKON' as const] };
    const one = [{ productId: 'p1', percent: 15 }];
    expect(checkEvent({ ...discount, discounts: one }, ['p1', 'p2'])?.problem).toBe(
      'discounts_required',
    );
    expect(checkEvent({ ...discount, discounts: [...one, ...one] }, ['p1'])?.problem).toBe(
      'duplicate_product',
    );
    expect(checkEvent({ ...discount, discounts: one }, ['p1'])).toBeNull();
  });
});

describe('weeksOf', () => {
  const day = (date: string, units: number) => ({
    date,
    units,
    valueIdr: units * 1000,
    transactions: 1,
  });

  it('adds days to Monday weeks, clips the ends and keeps a quiet week', () => {
    // 1 December 2026 is a Tuesday
    const weeks = weeksOf(
      [day('2026-12-01', 2), day('2026-12-06', 3), day('2026-12-15', 4)],
      '2026-12-01' as BusinessDate,
      '2026-12-16' as BusinessDate,
    );
    expect(weeks).toEqual([
      { from: '2026-12-01', to: '2026-12-06', units: 5, valueIdr: 5000, transactions: 2 },
      { from: '2026-12-07', to: '2026-12-13', units: 0, valueIdr: 0, transactions: 0 },
      { from: '2026-12-14', to: '2026-12-16', units: 4, valueIdr: 4000, transactions: 1 },
    ]);
  });
});
