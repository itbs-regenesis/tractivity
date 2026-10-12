import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { priceCart } from '../../src/domain/promo/engine';
import type { CartLine, PricingInput, Promotion } from '../../src/domain/promo/types';

// Monday 2026-10-12, 12:00 in Jakarta (05:00 UTC)
const AT = new Date('2026-10-12T05:00:00Z');
const OUTLET = 'outlet-1';

const line = (
  productId: string,
  qty: number,
  unitPrice: number,
  category: string | null = 'Serum',
): CartLine => ({
  productId,
  skuCode: productId.toUpperCase(),
  name: `Produk ${productId}`,
  category,
  qty,
  unitPrice,
});

let counter = 0;
function promo<T extends Promotion['type']>(
  type: T,
  params: Extract<Promotion, { type: T }>['params'],
  extra: Partial<Omit<Promotion, 'type' | 'params'>> = {},
): Promotion {
  counter += 1;
  return {
    id: `p${String(counter).padStart(3, '0')}`,
    name: `Promo ${counter}`,
    type,
    status: 'active',
    params,
    startsAt: new Date('2026-10-01T00:00:00Z'),
    endsAt: new Date('2026-11-01T00:00:00Z'),
    daysOfWeek: null,
    outletIds: null,
    eligibleProductIds: null,
    priority: 100,
    stacking: 'EXCLUSIVE',
    maxTotalUses: null,
    usesCount: 0,
    createdAt: new Date('2026-09-01T00:00:00Z'),
    ...extra,
  } as Promotion;
}

const price = (lines: CartLine[], promotions: Promotion[], extra: Partial<PricingInput> = {}) =>
  priceCart({
    outletId: OUTLET,
    at: AT,
    lines,
    promotions,
    giftStock: {},
    giftProducts: {},
    ...extra,
  });

describe('no promotions', () => {
  it('prices a plain cart', () => {
    const r = price([line('a', 2, 145_000), line('b', 1, 99_000)], []);
    expect(r.grossSubtotal).toBe(389_000);
    expect(r.discountTotal).toBe(0);
    expect(r.grandTotal).toBe(389_000);
    expect(r.explanations).toEqual([]);
  });

  it('handles an empty cart', () => {
    const r = price([], [promo('BASKET_AMOUNT', { amount: 5_000, minSubtotal: 0 })]);
    expect(r.grandTotal).toBe(0);
    expect(r.basket).toEqual([]);
  });
});

describe('PERCENT_OFF', () => {
  it('rounds half up to a whole rupiah', () => {
    // 12.5% of 3 x 99_990 = 299_970 -> 37_496.25 -> 37_496
    const r = price([line('a', 3, 99_990)], [promo('PERCENT_OFF', { percent: '12.5' })]);
    expect(r.lines[0]?.lineDiscount).toBe(37_496);
    // 10% of 12_345 = 1234.5 -> 1235
    const half = price([line('a', 1, 12_345)], [promo('PERCENT_OFF', { percent: '10' })]);
    expect(half.lines[0]?.lineDiscount).toBe(1_235);
  });

  it('only touches eligible SKUs and categories', () => {
    const bySku = price(
      [line('a', 1, 100_000), line('b', 1, 100_000)],
      [promo('PERCENT_OFF', { percent: '10' }, { eligibleProductIds: ['b'] })],
    );
    expect(bySku.lines.map((l) => l.lineDiscount)).toEqual([0, 10_000]);
    const byCategory = price(
      [line('a', 1, 100_000, 'Serum'), line('b', 1, 100_000, 'Masker')],
      [promo('PERCENT_OFF', { percent: '10', categories: ['Masker'] })],
    );
    expect(byCategory.lines.map((l) => l.lineDiscount)).toEqual([0, 10_000]);
  });

  it('100 percent makes the line free but never negative', () => {
    const r = price([line('a', 2, 50_000)], [promo('PERCENT_OFF', { percent: '100' })]);
    expect(r.grandTotal).toBe(0);
  });
});

describe('AMOUNT_OFF_PER_UNIT', () => {
  it('takes the amount off every unit, capped at the line subtotal', () => {
    const r = price([line('a', 3, 50_000)], [promo('AMOUNT_OFF_PER_UNIT', { amount: 10_000 })]);
    expect(r.lines[0]?.lineDiscount).toBe(30_000);
    const capped = price([line('a', 2, 5_000)], [promo('AMOUNT_OFF_PER_UNIT', { amount: 10_000 })]);
    expect(capped.lines[0]?.lineDiscount).toBe(10_000);
    expect(capped.grandTotal).toBe(0);
  });
});

describe('FIXED_UNIT_PRICE', () => {
  it('sells at the fixed price, and never raises a price', () => {
    const cheaper = price(
      [line('a', 2, 100_000)],
      [promo('FIXED_UNIT_PRICE', { unitPrice: 79_000 })],
    );
    expect(cheaper.grandTotal).toBe(158_000);
    const dearer = price(
      [line('a', 2, 70_000)],
      [promo('FIXED_UNIT_PRICE', { unitPrice: 79_000 })],
    );
    expect(dearer.grandTotal).toBe(140_000);
    expect(dearer.explanations).toEqual([]);
  });
});

describe('TIERED_QTY', () => {
  const tiers = [
    { minQty: 2, percent: '10' },
    { minQty: 3, percent: '15' },
  ];

  it('picks the highest tier reached', () => {
    expect(price([line('a', 1, 100_000)], [promo('TIERED_QTY', { tiers })]).discountTotal).toBe(0);
    expect(price([line('a', 2, 100_000)], [promo('TIERED_QTY', { tiers })]).discountTotal).toBe(
      20_000,
    );
    expect(price([line('a', 3, 100_000)], [promo('TIERED_QTY', { tiers })]).discountTotal).toBe(
      45_000,
    );
  });

  it('counts units across the eligible set', () => {
    const r = price(
      [line('a', 2, 100_000), line('b', 1, 50_000)],
      [promo('TIERED_QTY', { tiers })],
    );
    // 3 units reach the 15% tier on both lines
    expect(r.lines.map((l) => l.lineDiscount)).toEqual([30_000, 7_500]);
  });

  it('supports an amount per unit', () => {
    const r = price(
      [line('a', 3, 100_000)],
      [promo('TIERED_QTY', { tiers: [{ minQty: 3, amountPerUnit: 12_000 }] })],
    );
    expect(r.discountTotal).toBe(36_000);
  });
});

describe('BUY_X_GET_Y', () => {
  it('makes the cheapest eligible unit free (buy 2 get 1)', () => {
    const r = price(
      [line('a', 2, 100_000), line('b', 1, 40_000)],
      [promo('BUY_X_GET_Y', { buyQty: 2, getQty: 1, repeatable: false })],
    );
    expect(r.discountTotal).toBe(40_000);
    expect(r.lines.map((l) => l.lineDiscount)).toEqual([0, 40_000]);
  });

  it('does nothing below the threshold and is not repeatable by default', () => {
    const p = promo('BUY_X_GET_Y', { buyQty: 2, getQty: 1, repeatable: false });
    expect(price([line('a', 2, 100_000)], [p]).discountTotal).toBe(0);
    expect(price([line('a', 6, 100_000)], [p]).discountTotal).toBe(100_000);
  });

  it('repeats, and maxSets limits it', () => {
    const repeat = promo('BUY_X_GET_Y', { buyQty: 2, getQty: 1, repeatable: true });
    expect(price([line('a', 6, 100_000)], [repeat]).discountTotal).toBe(200_000);
    const limited = promo('BUY_X_GET_Y', { buyQty: 2, getQty: 1, repeatable: true, maxSets: 1 });
    expect(price([line('a', 6, 100_000)], [limited]).discountTotal).toBe(100_000);
  });

  it('can give a specific SKU free', () => {
    const r = price(
      [line('a', 2, 100_000), line('gift', 1, 30_000)],
      [
        promo(
          'BUY_X_GET_Y',
          { buyQty: 2, getQty: 1, rewardProductId: 'gift', repeatable: false },
          { eligibleProductIds: ['a'] },
        ),
      ],
    );
    expect(r.lines.map((l) => l.lineDiscount)).toEqual([0, 30_000]);
    // the reward must be in the cart
    const missing = price(
      [line('a', 2, 100_000)],
      [promo('BUY_X_GET_Y', { buyQty: 2, getQty: 1, rewardProductId: 'gift', repeatable: false })],
    );
    expect(missing.discountTotal).toBe(0);
  });

  it('claimed units are not eligible for line promotions', () => {
    const r = price(
      [line('a', 3, 100_000)],
      [
        promo('BUY_X_GET_Y', { buyQty: 2, getQty: 1, repeatable: false }, { priority: 1 }),
        promo('PERCENT_OFF', { percent: '50' }, { priority: 2 }),
      ],
    );
    // all 3 units are claimed by the set; the percent promotion finds nothing left
    expect(r.discountTotal).toBe(100_000);
  });
});

describe('BUNDLE_PRICE', () => {
  const items = [
    { productId: 'a', qty: 1 },
    { productId: 'b', qty: 2 },
  ];

  it('prices the set and splits the discount over its lines', () => {
    // set value 100_000 + 2 x 60_000 = 220_000, bundle 180_000 -> discount 40_000
    const r = price(
      [line('a', 1, 100_000), line('b', 2, 60_000)],
      [promo('BUNDLE_PRICE', { items, bundlePrice: 180_000, repeatable: false })],
    );
    expect(r.discountTotal).toBe(40_000);
    expect(r.grandTotal).toBe(180_000);
    expect(r.lines.reduce((sum, l) => sum + l.lineDiscount, 0)).toBe(40_000);
  });

  it('needs the full set, and repeats only when allowed', () => {
    const p = promo('BUNDLE_PRICE', { items, bundlePrice: 180_000, repeatable: true });
    expect(price([line('a', 1, 100_000), line('b', 1, 60_000)], [p]).discountTotal).toBe(0);
    const double = price([line('a', 2, 100_000), line('b', 4, 60_000)], [p]);
    expect(double.discountTotal).toBe(80_000);
    const single = promo('BUNDLE_PRICE', { items, bundlePrice: 180_000, repeatable: false });
    expect(price([line('a', 2, 100_000), line('b', 4, 60_000)], [single]).discountTotal).toBe(
      40_000,
    );
  });

  it('never raises the price when the bundle costs more than the parts', () => {
    const r = price(
      [line('a', 1, 100_000), line('b', 2, 60_000)],
      [promo('BUNDLE_PRICE', { items, bundlePrice: 300_000, repeatable: false })],
    );
    expect(r.discountTotal).toBe(0);
  });

  it('allocates an odd discount without losing a rupiah', () => {
    const r = price(
      [line('a', 1, 33_333), line('b', 1, 33_334)],
      [
        promo('BUNDLE_PRICE', {
          items: [
            { productId: 'a', qty: 1 },
            { productId: 'b', qty: 1 },
          ],
          bundlePrice: 60_000,
          repeatable: false,
        }),
      ],
    );
    expect(r.discountTotal).toBe(6_667);
    expect(r.grandTotal).toBe(60_000);
  });
});

describe('basket promotions', () => {
  it('BASKET_PERCENT respects the minimum and the cap', () => {
    const p = promo('BASKET_PERCENT', { percent: '10', minSubtotal: 200_000, maxDiscount: 25_000 });
    expect(price([line('a', 1, 150_000)], [p]).discountTotal).toBe(0);
    expect(price([line('a', 2, 150_000)], [p]).discountTotal).toBe(25_000); // 30_000 capped
    expect(price([line('a', 2, 100_000)], [p]).discountTotal).toBe(20_000);
  });

  it('BASKET_AMOUNT never exceeds the basket', () => {
    const p = promo('BASKET_AMOUNT', { amount: 50_000, minSubtotal: 0 });
    expect(price([line('a', 1, 30_000)], [p]).grandTotal).toBe(0);
    expect(price([line('a', 1, 120_000)], [p]).grandTotal).toBe(70_000);
  });

  it('measures the minimum after line discounts', () => {
    const r = price(
      [line('a', 2, 150_000)],
      [
        promo('PERCENT_OFF', { percent: '20' }), // 300_000 -> 240_000
        promo('BASKET_AMOUNT', { amount: 10_000, minSubtotal: 250_000 }),
      ],
    );
    expect(r.basket).toEqual([]);
  });

  it('splits the basket discount over lines by largest remainder, summing exactly', () => {
    const r = price(
      [line('a', 1, 10_001), line('b', 1, 10_002), line('c', 1, 10_003)],
      [promo('BASKET_AMOUNT', { amount: 1_000, minSubtotal: 0 })],
    );
    expect(r.lines.reduce((sum, l) => sum + l.basketDiscountAlloc, 0)).toBe(1_000);
    for (const l of r.lines)
      expect(l.total).toBe(l.subtotal - l.lineDiscount - l.basketDiscountAlloc);
  });

  it('applies the best EXCLUSIVE basket promotion plus STACKABLE ones on what is left', () => {
    const r = price(
      [line('a', 1, 1_000_000)],
      [
        promo('BASKET_PERCENT', { percent: '5', minSubtotal: 0 }, { priority: 1 }), // 50_000
        promo('BASKET_PERCENT', { percent: '10', minSubtotal: 0 }, { priority: 2 }), // 100_000, wins
        promo(
          'BASKET_AMOUNT',
          { amount: 20_000, minSubtotal: 0 },
          { priority: 3, stacking: 'STACKABLE' },
        ),
      ],
    );
    expect(r.basket.map((b) => b.amount)).toEqual([100_000, 20_000]);
    expect(r.grandTotal).toBe(880_000);
  });
});

describe('basket promotions stacked on a basket that is almost used up', () => {
  // Found by the property test: the second basket promotion was allocated over the original line
  // amounts instead of what the lines had left, pushing a line below zero.
  it('never takes more from a line than it has left', () => {
    const r = price(
      [line('b', 1, 0), line('c', 5, 59_076), line('a', 3, 59_088), line('d', 3, 59_088)],
      [
        promo(
          'BASKET_AMOUNT',
          { amount: 605_765, minSubtotal: 170_808 },
          { priority: 1, stacking: 'STACKABLE' },
        ),
        promo('BASKET_AMOUNT', { amount: 602_189, minSubtotal: 0 }, { priority: 1 }),
      ],
    );
    for (const l of r.lines) expect(l.total).toBeGreaterThanOrEqual(0);
    expect(r.grandTotal).toBe(0);
    expect(r.lines.reduce((sum, l) => sum + l.basketDiscountAlloc, 0)).toBe(r.grossSubtotal);
  });
});

describe('GIFT_WITH_PURCHASE', () => {
  const gift = promo('GIFT_WITH_PURCHASE', {
    giftProductId: 'gift',
    giftQty: 1,
    minSubtotal: 300_000,
  });
  const giftProducts = { gift: { skuCode: 'GIFT', name: 'Pouch' } };

  it('adds the gift when the minimum is reached and there is stock', () => {
    const r = price([line('a', 3, 100_000)], [gift], { giftStock: { gift: 5 }, giftProducts });
    expect(r.gifts).toEqual([
      {
        promotionId: gift.id,
        promotionName: gift.name,
        productId: 'gift',
        skuCode: 'GIFT',
        name: 'Pouch',
        qty: 1,
      },
    ]);
    expect(r.grandTotal).toBe(300_000);
  });

  it('skips it, and says why, when the gift is out of stock', () => {
    const r = price([line('a', 3, 100_000)], [gift], { giftStock: { gift: 0 }, giftProducts });
    expect(r.gifts).toEqual([]);
    expect(r.skipped).toEqual([
      { promotionId: gift.id, name: gift.name, reason: 'GIFT_OUT_OF_STOCK', productId: 'gift' },
    ]);
  });

  it('checks the minimum after discounts, and a required SKU', () => {
    const discounted = price(
      [line('a', 3, 100_000)],
      [promo('PERCENT_OFF', { percent: '10' }), gift],
      { giftStock: { gift: 5 }, giftProducts },
    );
    expect(discounted.gifts).toEqual([]); // 270_000 < 300_000
    const needsSku = promo('GIFT_WITH_PURCHASE', {
      giftProductId: 'gift',
      giftQty: 1,
      requiredProductId: 'b',
    });
    expect(
      price([line('a', 1, 10_000)], [needsSku], { giftStock: { gift: 5 }, giftProducts }).gifts,
    ).toEqual([]);
    expect(
      price([line('a', 1, 10_000), line('b', 1, 10_000)], [needsSku], {
        giftStock: { gift: 5 },
        giftProducts,
      }).gifts,
    ).toHaveLength(1);
  });

  it('does not hand out more gifts than there are units, across promotions', () => {
    const second = promo(
      'GIFT_WITH_PURCHASE',
      { giftProductId: 'gift', giftQty: 1 },
      { priority: 200 },
    );
    const r = price([line('a', 3, 100_000)], [gift, second], {
      giftStock: { gift: 1 },
      giftProducts,
    });
    expect(r.gifts).toHaveLength(1);
    expect(r.skipped).toHaveLength(1);
  });
});

describe('resolution order', () => {
  it('EXCLUSIVE: the largest discount wins; ties go to the lower priority number, then the older', () => {
    const small = promo('PERCENT_OFF', { percent: '10' });
    const big = promo('PERCENT_OFF', { percent: '20' });
    const r = price([line('a', 1, 100_000)], [small, big]);
    expect(r.lines[0]?.applied.map((a) => a.promotionId)).toEqual([big.id]);

    const first = promo('PERCENT_OFF', { percent: '10' }, { priority: 5 });
    const second = promo('AMOUNT_OFF_PER_UNIT', { amount: 10_000 }, { priority: 9 });
    const tie = price([line('a', 1, 100_000)], [second, first]);
    expect(tie.lines[0]?.applied.map((a) => a.promotionId)).toEqual([first.id]);

    const older = promo(
      'PERCENT_OFF',
      { percent: '10' },
      { createdAt: new Date('2026-01-01T00:00:00Z') },
    );
    const newer = promo(
      'AMOUNT_OFF_PER_UNIT',
      { amount: 10_000 },
      { createdAt: new Date('2026-02-01T00:00:00Z') },
    );
    const byAge = price([line('a', 1, 100_000)], [newer, older]);
    expect(byAge.lines[0]?.applied.map((a) => a.promotionId)).toEqual([older.id]);
  });

  it('STACKABLE promotions apply in priority order on the remaining price', () => {
    const r = price(
      [line('a', 1, 100_000)],
      [
        promo('PERCENT_OFF', { percent: '20' }, { priority: 1 }), // exclusive: -20_000 -> 80_000
        promo('PERCENT_OFF', { percent: '10' }, { priority: 2, stacking: 'STACKABLE' }), // -8_000
        promo('AMOUNT_OFF_PER_UNIT', { amount: 5_000 }, { priority: 3, stacking: 'STACKABLE' }), // -5_000
      ],
    );
    expect(r.lines[0]?.lineDiscount).toBe(33_000);
    expect(r.grandTotal).toBe(67_000);
  });

  it('the order of the input list never changes the result', () => {
    const promotions = [
      promo('PERCENT_OFF', { percent: '15' }, { priority: 2 }),
      promo('BUY_X_GET_Y', { buyQty: 2, getQty: 1, repeatable: true }, { priority: 1 }),
      promo('BASKET_PERCENT', { percent: '5', minSubtotal: 0 }, { stacking: 'STACKABLE' }),
    ];
    const cart = [line('a', 4, 120_000), line('b', 2, 80_000)];
    const forward = price(cart, promotions);
    const backward = price(cart, [...promotions].reverse());
    expect(backward).toEqual(forward);
  });
});

describe('which promotions run', () => {
  const base = [line('a', 1, 100_000)];
  const off = (extra: Partial<Promotion>) =>
    price(base, [promo('PERCENT_OFF', { percent: '10' }, extra)]).discountTotal;

  it('respects status, dates, weekday, outlet and the use cap', () => {
    expect(off({})).toBe(10_000);
    for (const status of ['draft', 'paused', 'expired'] as const) expect(off({ status })).toBe(0);
    expect(off({ startsAt: new Date('2026-10-12T05:00:01Z') })).toBe(0);
    expect(off({ endsAt: new Date('2026-10-12T05:00:00Z') })).toBe(0); // end is exclusive
    expect(off({ startsAt: new Date('2026-10-12T05:00:00Z') })).toBe(10_000); // start is inclusive
    expect(off({ daysOfWeek: [2, 3] })).toBe(0); // the sale is on a Monday (1)
    expect(off({ daysOfWeek: [1] })).toBe(10_000);
    expect(off({ outletIds: ['other'] })).toBe(0);
    expect(off({ outletIds: [OUTLET] })).toBe(10_000);
    expect(off({ maxTotalUses: 3, usesCount: 3 })).toBe(0);
    expect(off({ maxTotalUses: 3, usesCount: 2 })).toBe(10_000);
  });

  it('decides the weekday in Jakarta time, not UTC', () => {
    // 2026-10-11 20:00 UTC is Monday 03:00 in Jakarta
    const lateSunday = new Date('2026-10-11T20:00:00Z');
    const p = promo('PERCENT_OFF', { percent: '10' }, { daysOfWeek: [1] });
    expect(price(base, [p], { at: lateSunday }).discountTotal).toBe(10_000);
  });
});

describe('explanations', () => {
  it('lists each applied promotion for the cart', () => {
    const p = promo('PERCENT_OFF', { percent: '10' });
    const b = promo('BASKET_AMOUNT', { amount: 5_000, minSubtotal: 0 });
    const r = price([line('a', 1, 100_000)], [p, b]);
    expect(r.explanations.map((e) => e.kind)).toEqual(['line', 'basket']);
  });
});

// ---- properties

const promotionArb = fc
  .oneof(
    fc
      .record({ percent: fc.integer({ min: 1, max: 100 }).map(String) })
      .map((params) => promo('PERCENT_OFF', params)),
    fc
      .record({ amount: fc.integer({ min: 1, max: 300_000 }) })
      .map((params) => promo('AMOUNT_OFF_PER_UNIT', params)),
    fc
      .record({ unitPrice: fc.integer({ min: 0, max: 300_000 }) })
      .map((params) => promo('FIXED_UNIT_PRICE', params)),
    fc
      .record({
        minQty: fc.integer({ min: 1, max: 4 }),
        percent: fc.integer({ min: 1, max: 100 }).map(String),
      })
      .map((tier) => promo('TIERED_QTY', { tiers: [tier] })),
    fc
      .record({
        buyQty: fc.integer({ min: 1, max: 3 }),
        getQty: fc.integer({ min: 1, max: 2 }),
        repeatable: fc.boolean(),
      })
      .map((params) => promo('BUY_X_GET_Y', params)),
    fc
      .record({ bundlePrice: fc.integer({ min: 0, max: 600_000 }), repeatable: fc.boolean() })
      .map((params) =>
        promo('BUNDLE_PRICE', {
          ...params,
          items: [
            { productId: 'a', qty: 1 },
            { productId: 'b', qty: 1 },
          ],
        }),
      ),
    fc
      .record({
        percent: fc.integer({ min: 1, max: 100 }).map(String),
        minSubtotal: fc.integer({ min: 0, max: 500_000 }),
      })
      .map((params) => promo('BASKET_PERCENT', params)),
    fc
      .record({
        amount: fc.integer({ min: 1, max: 900_000 }),
        minSubtotal: fc.integer({ min: 0, max: 500_000 }),
      })
      .map((params) => promo('BASKET_AMOUNT', params)),
  )
  .chain((p) =>
    fc
      .record({ priority: fc.integer({ min: 1, max: 5 }), stackable: fc.boolean() })
      .map(
        ({ priority, stackable }) =>
          ({ ...p, priority, stacking: stackable ? 'STACKABLE' : 'EXCLUSIVE' }) as Promotion,
      ),
  );

const cartArb = fc
  .uniqueArray(fc.constantFrom('a', 'b', 'c', 'd'), { minLength: 1, maxLength: 4 })
  .chain((ids) =>
    fc.tuple(
      ...ids.map((id) =>
        fc
          .record({
            qty: fc.integer({ min: 1, max: 7 }),
            unitPrice: fc.integer({ min: 0, max: 400_000 }),
          })
          .map((v) => line(id, v.qty, v.unitPrice)),
      ),
    ),
  );

describe('properties', () => {
  it('totals are consistent and never negative, for any cart and any promotions', () => {
    fc.assert(
      fc.property(cartArb, fc.array(promotionArb, { maxLength: 6 }), (cart, promotions) => {
        const r = price(cart, promotions);
        let linesTotal = 0;
        let discounts = 0;
        for (const l of r.lines) {
          expect(l.total).toBeGreaterThanOrEqual(0);
          expect(l.lineDiscount).toBeGreaterThanOrEqual(0);
          expect(l.basketDiscountAlloc).toBeGreaterThanOrEqual(0);
          expect(l.lineDiscount + l.basketDiscountAlloc).toBeLessThanOrEqual(l.subtotal);
          expect(l.total).toBe(l.subtotal - l.lineDiscount - l.basketDiscountAlloc);
          expect(l.applied.reduce((sum, a) => sum + a.amount, 0)).toBe(l.lineDiscount);
          linesTotal += l.total;
          discounts += l.lineDiscount + l.basketDiscountAlloc;
        }
        expect(r.grandTotal).toBe(linesTotal);
        expect(r.discountTotal).toBe(discounts);
        expect(r.grossSubtotal - r.discountTotal).toBe(r.grandTotal);
        expect(r.lines.reduce((sum, l) => sum + l.basketDiscountAlloc, 0)).toBe(
          r.basket.reduce((sum, b) => sum + b.amount, 0),
        );
      }),
      { numRuns: Number(process.env.FC_RUNS ?? 400) },
    );
  });

  it('is deterministic and independent of promotion input order', () => {
    fc.assert(
      fc.property(cartArb, fc.array(promotionArb, { maxLength: 6 }), (cart, promotions) => {
        const once = price(cart, promotions);
        expect(price(cart, promotions)).toEqual(once);
        expect(price(cart, [...promotions].reverse())).toEqual(once);
      }),
      { numRuns: Number(process.env.FC_RUNS ?? 300) },
    );
  });
});
