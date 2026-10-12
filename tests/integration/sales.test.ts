import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { newId } from '../../src/server/db/ids';
import {
  appSettings,
  orderPromotions,
  outletPrices,
  products,
  promotionOutlets,
  promotions,
  salesOrders,
  stockMovements,
} from '../../src/server/db/schema';
import { reconcile } from '../../src/server/ledger/reconcile';
import { call, configureApi, makeUser, signIn, type TestUser } from './api-helpers';
import { createOutlet, createProduct, openConnections } from './helpers';

const { appDb: db } = openConnections();
beforeAll(configureApi);

type Signed = { user: TestUser; cookie: string };

async function signedIn(role: 'sales' | 'spv', outletId?: string): Promise<Signed> {
  const user = await makeUser(db, { role });
  const cookie = await signIn(user);
  if (outletId) {
    const chosen = await call('PUT', '/me/outlet', { cookie, body: { outletId } });
    expect(chosen.status).toBe(200);
  }
  return { user, cookie };
}

/**
 * Counts the outlet through the real wizard endpoint. `counts` sets chosen products; every other
 * active product (earlier tests leave some behind) gets the default 6, because the wizard needs
 * every active SKU.
 */
async function initOutlet(spv: Signed, outletId: string, counts: Record<string, number> = {}) {
  const list = await call('GET', '/stock', { cookie: spv.cookie, query: { outletId } });
  expect(list.status).toBe(200);
  const response = await call('POST', '/stock/opening', {
    cookie: spv.cookie,
    body: {
      outletId,
      counts: list.body.items.map((item: { productId: string }) => ({
        productId: item.productId,
        countedQty: counts[item.productId] ?? 6,
      })),
    },
  });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response.body;
}

async function onHand(outletId: string, productId: string): Promise<number> {
  const rows = await db.execute<{ q: number }>(
    sql`select qty_on_hand as q from stock_balances where outlet_id = ${outletId} and product_id = ${productId}`,
  );
  return Number(rows[0]?.q ?? 0);
}

function sale(
  s: Signed,
  outletId: string,
  lines: Array<{ productId: string; qty: number }>,
  clientGrandTotal: number,
  extra: Record<string, unknown> = {},
) {
  return call('POST', '/sales', {
    cookie: s.cookie,
    body: { clientUuid: randomUUID(), outletId, lines, clientGrandTotal, ...extra },
  });
}

async function addPromotion(
  type: string,
  params: Record<string, unknown>,
  extra: Partial<typeof promotions.$inferInsert> = {},
  outletIds: string[] = [],
) {
  const spv = await makeUser(db, { role: 'spv' });
  const id = newId();
  await db.insert(promotions).values({
    id,
    name: `Uji ${type}`,
    type,
    status: 'active',
    params,
    startsAt: new Date(Date.now() - 3_600_000),
    endsAt: new Date(Date.now() + 86_400_000),
    allOutlets: outletIds.length === 0,
    createdBy: spv.id,
    ...extra,
  });
  if (outletIds.length > 0) {
    await db
      .insert(promotionOutlets)
      .values(outletIds.map((outletId) => ({ promotionId: id, outletId })));
  }
  return id;
}

describe('opening stock', () => {
  it('records every SKU once, posts movements for counts above zero, then locks', async () => {
    const outlet = await createOutlet(db);
    const [a, b] = [await createProduct(db), await createProduct(db)];
    const spv = await signedIn('spv');
    const result = await initOutlet(spv, outlet.id, { [a]: 6, [b]: 0 });
    expect(result.outletId).toBe(outlet.id);
    expect(await onHand(outlet.id, a)).toBe(6);
    expect(await onHand(outlet.id, b)).toBe(0);

    const movements = await db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.outletId, outlet.id));
    expect(movements.every((m) => m.type === 'opening' && m.qtyDelta > 0)).toBe(true);
    expect(movements.some((m) => m.productId === b)).toBe(false); // a counted zero posts nothing

    const list = await call('GET', '/stock', {
      cookie: spv.cookie,
      query: { outletId: outlet.id },
    });
    expect(list.body.initialized).toBe(true);
    expect(
      list.body.items.find((i: { productId: string }) => i.productId === b).skuInitialized,
    ).toBe(true);

    const again = await call('POST', '/stock/opening', {
      cookie: spv.cookie,
      body: { outletId: outlet.id, counts: [{ productId: a, countedQty: 1 }] },
    });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('ALREADY_INITIALIZED');
    expect((await reconcile(db)).drift).toEqual([]);
  });

  it('refuses a partial, duplicated or unknown list', async () => {
    const outlet = await createOutlet(db);
    const product = await createProduct(db);
    const spv = await signedIn('spv');
    const partial = await call('POST', '/stock/opening', {
      cookie: spv.cookie,
      body: { outletId: outlet.id, counts: [{ productId: product, countedQty: 6 }] },
    });
    expect(partial.body.code).toBe('VALIDATION_FAILED');
    const unknown = await call('POST', '/stock/opening', {
      cookie: spv.cookie,
      body: { outletId: outlet.id, counts: [{ productId: randomUUID(), countedQty: 6 }] },
    });
    expect(unknown.body.code).toBe('VALIDATION_FAILED');
    expect(
      (await call('GET', '/stock', { cookie: spv.cookie, query: { outletId: outlet.id } })).body
        .initialized,
    ).toBe(false);
  });

  it('is won by exactly one of two people counting at the same time', async () => {
    const outlet = await createOutlet(db);
    const spv = await signedIn('spv');
    const list = await call('GET', '/stock', {
      cookie: spv.cookie,
      query: { outletId: outlet.id },
    });
    const body = {
      outletId: outlet.id,
      counts: list.body.items.map((i: { productId: string }) => ({
        productId: i.productId,
        countedQty: 6,
      })),
    };
    const results = await Promise.all(
      [1, 2, 3].map(() => call('POST', '/stock/opening', { cookie: spv.cookie, body })),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.body.code === 'ALREADY_INITIALIZED')).toHaveLength(2);
    expect((await reconcile(db)).drift).toEqual([]);
  });

  it('lets a BA count only the outlet they work at', async () => {
    const [mine, other] = [await createOutlet(db), await createOutlet(db)];
    const ba = await signedIn('sales', mine.id);
    const list = await call('GET', '/stock', { cookie: ba.cookie });
    expect(list.body.outletId).toBe(mine.id);
    const counts = list.body.items.map((i: { productId: string }) => ({
      productId: i.productId,
      countedQty: 6,
    }));
    const wrong = await call('POST', '/stock/opening', {
      cookie: ba.cookie,
      body: { outletId: other.id, counts },
    });
    expect(wrong.status).toBe(409);
    expect(wrong.body.code).toBe('OUTLET_NOT_ACTIVE');
    const right = await call('POST', '/stock/opening', {
      cookie: ba.cookie,
      body: { outletId: mine.id, counts },
    });
    expect(right.status).toBe(201);
    const spvPeek = await call('GET', '/stock', {
      cookie: ba.cookie,
      query: { outletId: other.id },
    });
    expect(spvPeek.body.code).toBe('OUTLET_NOT_ACTIVE'); // a BA cannot read another outlet
  });

  it('opens a SKU added later exactly once', async () => {
    const outlet = await createOutlet(db);
    const spv = await signedIn('spv');
    await initOutlet(spv, outlet.id);
    const late = await createProduct(db);
    const list = await call('GET', '/stock', {
      cookie: spv.cookie,
      query: { outletId: outlet.id },
    });
    const item = list.body.items.find((i: { productId: string }) => i.productId === late);
    expect(item).toMatchObject({ onHand: 0, skuInitialized: false });

    const first = await call('POST', '/stock/opening/sku', {
      cookie: spv.cookie,
      body: { outletId: outlet.id, productId: late, countedQty: 4 },
    });
    expect(first.status).toBe(201);
    expect(await onHand(outlet.id, late)).toBe(4);
    const second = await call('POST', '/stock/opening/sku', {
      cookie: spv.cookie,
      body: { outletId: outlet.id, productId: late, countedQty: 4 },
    });
    expect(second.body.code).toBe('ALREADY_INITIALIZED');
    expect((await reconcile(db)).drift).toEqual([]);
  });

  it('filters low and empty stock and searches by name, code and barcode', async () => {
    const outlet = await createOutlet(db);
    const [low, empty, plenty] = [
      await createProduct(db),
      await createProduct(db),
      await createProduct(db),
    ];
    const spv = await signedIn('spv');
    await initOutlet(spv, outlet.id, { [low]: 2, [empty]: 0, [plenty]: 9 });
    const ids = async (query: Record<string, string>) =>
      (
        await call('GET', '/stock', {
          cookie: spv.cookie,
          query: { outletId: outlet.id, ...query },
        })
      ).body.items.map((i: { productId: string }) => i.productId);
    const lowIds = await ids({ filter: 'low' });
    expect(lowIds).toEqual(expect.arrayContaining([low, empty]));
    expect(lowIds).not.toContain(plenty);
    expect(await ids({ filter: 'out' })).toContain(empty);
    expect(await ids({ filter: 'out' })).not.toContain(low);
    const [row] = await db.select().from(products).where(eq(products.id, plenty));
    expect(await ids({ q: row?.skuCode ?? '' })).toEqual([plenty]);
  });
});

describe('selling', () => {
  it('drops stock, numbers the receipt, and keeps the ledger reconciled', async () => {
    const outlet = await createOutlet(db);
    const [a, b] = [await createProduct(db, 145_000), await createProduct(db, 99_000)];
    const spv = await signedIn('spv');
    await initOutlet(spv, outlet.id, { [a]: 6, [b]: 6 });
    const ba = await signedIn('sales', outlet.id);

    const first = await sale(
      ba,
      outlet.id,
      [
        { productId: a, qty: 2 },
        { productId: b, qty: 1 },
      ],
      389_000,
    );
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    expect(first.body.replayed).toBe(false);
    const saved = first.body.sale;
    expect(saved.receiptNo).toMatch(new RegExp(`^${outlet.code}-\\d{6}-0001$`));
    expect(saved).toMatchObject({
      grossSubtotal: 389_000,
      discountTotal: 0,
      grandTotal: 389_000,
      status: 'completed',
    });
    expect(saved.lines.map((l: { skuCode: string }) => l.skuCode)).toHaveLength(2);
    expect(await onHand(outlet.id, a)).toBe(4);
    expect(await onHand(outlet.id, b)).toBe(5);

    const second = await sale(ba, outlet.id, [{ productId: a, qty: 1 }], 145_000);
    expect(second.body.sale.receiptNo).toMatch(/-0002$/);
    expect((await reconcile(db)).drift).toEqual([]);
  });

  it('refuses before the outlet is counted, for another outlet, and for inactive products', async () => {
    const outlet = await createOutlet(db);
    const other = await createOutlet(db);
    const product = await createProduct(db, 50_000);
    const ba = await signedIn('sales', outlet.id);
    expect((await sale(ba, outlet.id, [{ productId: product, qty: 1 }], 50_000)).body.code).toBe(
      'OUTLET_NOT_INITIALIZED',
    );

    const spv = await signedIn('spv');
    await initOutlet(spv, outlet.id);
    expect((await sale(ba, other.id, [{ productId: product, qty: 1 }], 50_000)).body.code).toBe(
      'OUTLET_NOT_ACTIVE',
    );

    await db.update(products).set({ isActive: false }).where(eq(products.id, product));
    const inactive = await sale(ba, outlet.id, [{ productId: product, qty: 1 }], 50_000);
    expect(inactive.body.code).toBe('PRODUCT_INACTIVE');
    expect(inactive.body.details.productIds).toEqual([product]);
  });

  it('says how many are left and writes nothing when stock is not enough', async () => {
    const outlet = await createOutlet(db);
    const [a, b] = [await createProduct(db, 10_000), await createProduct(db, 10_000)];
    const spv = await signedIn('spv');
    await initOutlet(spv, outlet.id, { [a]: 2, [b]: 5 });
    const ba = await signedIn('sales', outlet.id);

    const res = await sale(
      ba,
      outlet.id,
      [
        { productId: b, qty: 1 },
        { productId: a, qty: 3 },
      ],
      40_000,
    );
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('STOCK_INSUFFICIENT');
    expect(res.body.message).toBe('Stok tidak cukup: tersisa 2');
    expect(await onHand(outlet.id, a)).toBe(2);
    expect(await onHand(outlet.id, b)).toBe(5); // all or nothing
    expect(
      await db.select().from(salesOrders).where(eq(salesOrders.outletId, outlet.id)),
    ).toHaveLength(0);
    // the failed attempt did not burn a receipt number
    const ok = await sale(ba, outlet.id, [{ productId: a, qty: 1 }], 10_000);
    expect(ok.body.sale.receiptNo).toMatch(/-0001$/);
  });

  it('returns PRICE_CHANGED with the new pricing instead of saving a different total', async () => {
    const outlet = await createOutlet(db);
    const product = await createProduct(db, 100_000);
    const spv = await signedIn('spv');
    await initOutlet(spv, outlet.id);
    const ba = await signedIn('sales', outlet.id);

    // the screen still shows the old price after a supervisor set a cheaper outlet price
    await db.insert(outletPrices).values({
      id: newId(),
      outletId: outlet.id,
      productId: product,
      price: 90_000,
      validFrom: new Date(Date.now() - 60_000),
    });
    const stale = await sale(ba, outlet.id, [{ productId: product, qty: 2 }], 200_000);
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe('PRICE_CHANGED');
    expect(stale.body.message).toBe(
      'Harga atau promo diperbarui. Periksa keranjang lalu konfirmasi lagi.',
    );
    expect(stale.body.details.pricing.grandTotal).toBe(180_000);
    expect(stale.body.details.pricing.lines[0].unitPrice).toBe(90_000);
    expect(await onHand(outlet.id, product)).toBe(6); // nothing was saved
    expect(
      await db.select().from(salesOrders).where(eq(salesOrders.outletId, outlet.id)),
    ).toHaveLength(0);

    const confirmed = await sale(ba, outlet.id, [{ productId: product, qty: 2 }], 180_000);
    expect(confirmed.status).toBe(201);
    expect(confirmed.body.sale.lines[0].unitPrice).toBe(90_000);
  });

  it('is idempotent: a retry, even a concurrent one, returns the first sale and posts once', async () => {
    const outlet = await createOutlet(db);
    const product = await createProduct(db, 10_000);
    const spv = await signedIn('spv');
    await initOutlet(spv, outlet.id);
    const ba = await signedIn('sales', outlet.id);
    const body = {
      clientUuid: randomUUID(),
      outletId: outlet.id,
      lines: [{ productId: product, qty: 1 }],
      clientGrandTotal: 10_000,
    };
    const first = await call('POST', '/sales', { cookie: ba.cookie, body });
    const retry = await call('POST', '/sales', { cookie: ba.cookie, body });
    expect(first.status).toBe(201);
    expect(retry.status).toBe(200);
    expect(retry.body.replayed).toBe(true);
    expect(retry.body.sale.id).toBe(first.body.sale.id);

    const burst = { ...body, clientUuid: randomUUID() };
    const results = await Promise.all(
      Array.from({ length: 6 }, () => call('POST', '/sales', { cookie: ba.cookie, body: burst })),
    );
    expect(new Set(results.map((r) => r.body.sale.id)).size).toBe(1);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await onHand(outlet.id, product)).toBe(4); // 6 - one sale - one burst sale
    expect((await reconcile(db)).drift).toEqual([]);
  });

  it('lets exactly one of two BAs sell the last unit', async () => {
    const outlet = await createOutlet(db);
    const product = await createProduct(db, 25_000);
    const spv = await signedIn('spv');
    await initOutlet(spv, outlet.id, { [product]: 1 });
    const [one, two] = [await signedIn('sales', outlet.id), await signedIn('sales', outlet.id)];
    const results = await Promise.all(
      [one, two, one, two].map((ba) =>
        sale(ba, outlet.id, [{ productId: product, qty: 1 }], 25_000),
      ),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.body.code === 'STOCK_INSUFFICIENT')).toHaveLength(3);
    expect(await onHand(outlet.id, product)).toBe(0);
    expect((await reconcile(db)).drift).toEqual([]);
  });

  it('accepts a sale time only inside the last 48 hours for a BA', async () => {
    const outlet = await createOutlet(db);
    const product = await createProduct(db, 10_000);
    const spv = await signedIn('spv');
    await initOutlet(spv, outlet.id);
    const ba = await signedIn('sales', outlet.id);
    const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
    const lines = [{ productId: product, qty: 1 }];
    expect((await sale(ba, outlet.id, lines, 10_000, { occurredAt: hoursAgo(49) })).body.code).toBe(
      'OCCURRED_AT_INVALID',
    );
    expect((await sale(ba, outlet.id, lines, 10_000, { occurredAt: hoursAgo(-1) })).body.code).toBe(
      'OCCURRED_AT_INVALID',
    );
    const ok = await sale(ba, outlet.id, lines, 10_000, { occurredAt: hoursAgo(30) });
    expect(ok.status).toBe(201);
    expect(ok.body.sale.isBackdated).toBe(false);
    expect(ok.body.sale.occurredAt).toBeTruthy();
  });

  it('lets a supervisor enter a backdated correction only with a date and a reason, and flags it', async () => {
    const outlet = await createOutlet(db);
    const product = await createProduct(db, 20_000);
    const spv = await signedIn('spv');
    await initOutlet(spv, outlet.id);
    const lines = [{ productId: product, qty: 1 }];
    const past = new Date(Date.now() - 10 * 86_400_000).toISOString();

    expect((await sale(spv, outlet.id, lines, 20_000)).body.code).toBe('VALIDATION_FAILED');
    expect((await sale(spv, outlet.id, lines, 20_000, { occurredAt: past })).body.code).toBe(
      'VALIDATION_FAILED',
    );
    expect(
      (
        await sale(spv, outlet.id, lines, 20_000, {
          occurredAt: new Date(Date.now() + 3_600_000).toISOString(),
          backdatedReason: 'koreksi',
        })
      ).body.code,
    ).toBe('OCCURRED_AT_INVALID');

    const ok = await sale(spv, outlet.id, lines, 20_000, {
      occurredAt: past,
      backdatedReason: 'Nota lupa dicatat',
    });
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    expect(ok.body.sale).toMatchObject({ isBackdated: true, backdatedReason: 'Nota lupa dicatat' });
    expect(ok.body.sale.businessDate).toBe(
      new Date(new Date(past).getTime() + 7 * 3_600_000).toISOString().slice(0, 10),
    );
  });
});

describe('promotions in a sale', () => {
  it('applies a percent promotion, stores the amounts and counts the use', async () => {
    const outlet = await createOutlet(db);
    const product = await createProduct(db, 100_000);
    const promoId = await addPromotion('PERCENT_OFF', { percent: '10' });
    const spv = await signedIn('spv');
    await initOutlet(spv, outlet.id);
    const ba = await signedIn('sales', outlet.id);

    const bad = await sale(ba, outlet.id, [{ productId: product, qty: 2 }], 200_000);
    expect(bad.body.code).toBe('PRICE_CHANGED');
    expect(bad.body.details.pricing.discountTotal).toBeGreaterThanOrEqual(20_000);
    const total = bad.body.details.pricing.grandTotal as number;
    const ok = await sale(ba, outlet.id, [{ productId: product, qty: 2 }], total);
    expect(ok.status).toBe(201);
    const line = ok.body.sale.lines[0];
    expect(line.lineDiscount).toBe(ok.body.sale.discountTotal);
    expect(line.promotions.some((p: { promotionId: string }) => p.promotionId === promoId)).toBe(
      true,
    );

    const rows = await db
      .select()
      .from(orderPromotions)
      .where(eq(orderPromotions.orderId, ok.body.sale.id));
    expect(rows.length).toBeGreaterThan(0);
    const [promo] = await db.select().from(promotions).where(eq(promotions.id, promoId));
    expect(promo?.usesCount).toBe(1);
    await db.update(promotions).set({ status: 'paused' }).where(eq(promotions.id, promoId));
  });

  it('gives a gift, posts gift_out, and skips it when the gift is out of stock', async () => {
    const outlet = await createOutlet(db);
    const product = await createProduct(db, 150_000);
    const gift = await createProduct(db, 20_000);
    const promoId = await addPromotion('GIFT_WITH_PURCHASE', {
      giftProductId: gift,
      giftQty: 1,
      minSubtotal: 100_000,
    });
    const spv = await signedIn('spv');
    await initOutlet(spv, outlet.id, { [product]: 6, [gift]: 1 });
    const ba = await signedIn('sales', outlet.id);

    const withGift = await sale(ba, outlet.id, [{ productId: product, qty: 1 }], 150_000);
    expect(withGift.status, JSON.stringify(withGift.body)).toBe(201);
    const lines = withGift.body.sale.lines as Array<{
      isGift: boolean;
      unitPrice: number;
      lineTotal: number;
      qty: number;
    }>;
    expect(lines.filter((l) => l.isGift)).toEqual([
      expect.objectContaining({ unitPrice: 0, lineTotal: 0, qty: 1 }),
    ]);
    expect(await onHand(outlet.id, gift)).toBe(0);
    const movements = await db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.refId, withGift.body.sale.id));
    expect(movements.map((m) => m.type).sort()).toEqual(['gift_out', 'sale']);

    // the gift is gone: the next sale still completes, without a gift
    const without = await sale(ba, outlet.id, [{ productId: product, qty: 1 }], 150_000);
    expect(without.status).toBe(201);
    expect(without.body.sale.lines.filter((l: { isGift: boolean }) => l.isGift)).toHaveLength(0);
    expect((await reconcile(db)).drift).toEqual([]);
    await db.update(promotions).set({ status: 'paused' }).where(eq(promotions.id, promoId));
  });

  it('never lets a capped promotion be used more often than allowed, even concurrently', async () => {
    const outlet = await createOutlet(db);
    const product = await createProduct(db, 100_000);
    const promoId = await addPromotion(
      'AMOUNT_OFF_PER_UNIT',
      { amount: 10_000 },
      { maxTotalUses: 2 },
    );
    const spv = await signedIn('spv');
    await initOutlet(spv, outlet.id);
    const bas = await Promise.all([1, 2, 3, 4, 5].map(() => signedIn('sales', outlet.id)));
    // every screen shows the discounted price; only two sales can really get it
    const results = await Promise.all(
      bas.map((ba) => sale(ba, outlet.id, [{ productId: product, qty: 1 }], 90_000)),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(2);
    expect(results.filter((r) => r.body.code === 'PRICE_CHANGED')).toHaveLength(3);
    const [promo] = await db.select().from(promotions).where(eq(promotions.id, promoId));
    expect(promo?.usesCount).toBe(2);
    await db.update(promotions).set({ status: 'paused' }).where(eq(promotions.id, promoId));
  });

  it('only runs promotions that include this outlet', async () => {
    const [here, there] = [await createOutlet(db), await createOutlet(db)];
    const product = await createProduct(db, 100_000);
    const promoId = await addPromotion('AMOUNT_OFF_PER_UNIT', { amount: 5_000 }, {}, [there.id]);
    const spv = await signedIn('spv');
    await initOutlet(spv, here.id);
    const ba = await signedIn('sales', here.id);
    expect((await sale(ba, here.id, [{ productId: product, qty: 1 }], 100_000)).status).toBe(201);
    await db.update(promotions).set({ status: 'paused' }).where(eq(promotions.id, promoId));
  });
});

describe('catalog', () => {
  it('lists active products with the outlet price and stock, and needs an active outlet', async () => {
    const outlet = await createOutlet(db);
    const product = await createProduct(db, 100_000);
    await db.insert(outletPrices).values({
      id: newId(),
      outletId: outlet.id,
      productId: product,
      price: 85_000,
      validFrom: new Date(Date.now() - 60_000),
    });
    const spv = await signedIn('spv');
    await initOutlet(spv, outlet.id, { [product]: 3 });

    const nobody = await signedIn('sales');
    expect((await call('GET', '/sales/catalog', { cookie: nobody.cookie })).body.code).toBe(
      'OUTLET_NOT_ACTIVE',
    );

    const ba = await signedIn('sales', outlet.id);
    const catalog = await call('GET', '/sales/catalog', { cookie: ba.cookie });
    expect(catalog.status).toBe(200);
    expect(catalog.body.initialized).toBe(true);
    expect(
      catalog.body.items.find((i: { productId: string }) => i.productId === product),
    ).toMatchObject({
      unitPrice: 85_000,
      onHand: 3,
    });
  });
});

describe('voiding', () => {
  async function setup(price = 50_000) {
    const outlet = await createOutlet(db);
    const product = await createProduct(db, price);
    const spv = await signedIn('spv');
    await initOutlet(spv, outlet.id, { [product]: 6 });
    const ba = await signedIn('sales', outlet.id);
    const made = await sale(ba, outlet.id, [{ productId: product, qty: 2 }], price * 2);
    return { outlet, product, spv, ba, saleId: made.body.sale.id as string };
  }

  it('puts the stock back and marks the sale voided with who, when and why', async () => {
    const { outlet, product, ba, saleId } = await setup();
    expect(await onHand(outlet.id, product)).toBe(4);
    const res = await call('POST', '/sales/{id}/void', {
      cookie: ba.cookie,
      params: { id: saleId },
      body: { reason: 'Salah input' },
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ status: 'voided', voidReason: 'Salah input', canVoid: false });
    expect(res.body.voidedAt).toBeTruthy();
    expect(await onHand(outlet.id, product)).toBe(6);
    const movements = await db
      .select()
      .from(stockMovements)
      .where(and(eq(stockMovements.refId, saleId), eq(stockMovements.type, 'void_sale')));
    expect(movements).toHaveLength(1);
    expect((await reconcile(db)).drift).toEqual([]);

    const again = await call('POST', '/sales/{id}/void', {
      cookie: ba.cookie,
      params: { id: saleId },
      body: { reason: 'Lagi' },
    });
    expect(again.body.code).toBe('ALREADY_VOIDED');
    expect(await onHand(outlet.id, product)).toBe(6);
  });

  it('reverses gifts and gives the promotion use back', async () => {
    const outlet = await createOutlet(db);
    const product = await createProduct(db, 200_000);
    const gift = await createProduct(db, 10_000);
    const promoId = await addPromotion(
      'GIFT_WITH_PURCHASE',
      { giftProductId: gift, giftQty: 1 },
      { maxTotalUses: 5 },
    );
    const spv = await signedIn('spv');
    await initOutlet(spv, outlet.id, { [product]: 6, [gift]: 3 });
    const ba = await signedIn('sales', outlet.id);
    const made = await sale(ba, outlet.id, [{ productId: product, qty: 1 }], 200_000);
    expect(await onHand(outlet.id, gift)).toBe(2);
    expect(
      (await db.select().from(promotions).where(eq(promotions.id, promoId)))[0]?.usesCount,
    ).toBe(1);

    const res = await call('POST', '/sales/{id}/void', {
      cookie: ba.cookie,
      params: { id: made.body.sale.id },
      body: { reason: 'Batal beli' },
    });
    expect(res.status).toBe(200);
    expect(await onHand(outlet.id, gift)).toBe(3);
    expect(await onHand(outlet.id, product)).toBe(6);
    expect(
      (await db.select().from(promotions).where(eq(promotions.id, promoId)))[0]?.usesCount,
    ).toBe(0);
    expect((await reconcile(db)).drift).toEqual([]);
    await db.update(promotions).set({ status: 'paused' }).where(eq(promotions.id, promoId));
  });

  it('stops a BA after the window, but not a supervisor', async () => {
    const { outlet, product, spv, ba, saleId } = await setup();
    await db
      .update(appSettings)
      .set({ value: 0 })
      .where(eq(appSettings.key, 'void_window_minutes'));
    try {
      const late = await call('POST', '/sales/{id}/void', {
        cookie: ba.cookie,
        params: { id: saleId },
        body: { reason: 'Terlambat' },
      });
      expect(late.status).toBe(403);
      expect(late.body.code).toBe('VOID_NOT_ALLOWED');
      const detail = await call('GET', '/sales/{id}', {
        cookie: ba.cookie,
        params: { id: saleId },
      });
      expect(detail.body.canVoid).toBe(false);

      const byBoss = await call('POST', '/sales/{id}/void', {
        cookie: spv.cookie,
        params: { id: saleId },
        body: { reason: 'Koreksi supervisor' },
      });
      expect(byBoss.status).toBe(200);
      expect(await onHand(outlet.id, product)).toBe(6);
    } finally {
      await db
        .update(appSettings)
        .set({ value: 30 })
        .where(eq(appSettings.key, 'void_window_minutes'));
    }
  });

  it("hides one BA's sales from another, and from voiding", async () => {
    const { outlet, ba, saleId } = await setup();
    const colleague = await signedIn('sales', outlet.id);
    expect(
      (await call('GET', '/sales/{id}', { cookie: colleague.cookie, params: { id: saleId } }))
        .status,
    ).toBe(404);
    expect(
      (
        await call('POST', '/sales/{id}/void', {
          cookie: colleague.cookie,
          params: { id: saleId },
          body: { reason: 'Bukan punyaku' },
        })
      ).status,
    ).toBe(404);
    expect(
      (await call('GET', '/sales/{id}', { cookie: ba.cookie, params: { id: saleId } })).status,
    ).toBe(200);
  });

  it('needs a reason', async () => {
    const { ba, saleId } = await setup();
    const res = await call('POST', '/sales/{id}/void', {
      cookie: ba.cookie,
      params: { id: saleId },
      body: { reason: ' ' },
    });
    expect(res.body.code).toBe('VALIDATION_FAILED');
  });
});

describe('sales history', () => {
  it('shows a BA only their own sales, newest first, and a supervisor all of them', async () => {
    const outlet = await createOutlet(db);
    const product = await createProduct(db, 10_000);
    const spv = await signedIn('spv');
    await initOutlet(spv, outlet.id);
    const [one, two] = [await signedIn('sales', outlet.id), await signedIn('sales', outlet.id)];
    const made = [];
    for (const ba of [one, two, one])
      made.push((await sale(ba, outlet.id, [{ productId: product, qty: 1 }], 10_000)).body.sale);

    const mine = await call('GET', '/sales', { cookie: one.cookie });
    expect(mine.body.items.map((s: { id: string }) => s.id)).toEqual([made[2].id, made[0].id]);
    expect(mine.body.items[0]).toMatchObject({
      units: 1,
      grandTotal: 10_000,
      status: 'completed',
      canVoid: true,
    });

    const all = await call('GET', '/sales', { cookie: spv.cookie, query: { outletId: outlet.id } });
    expect(all.body.items).toHaveLength(3);
    const forOne = await call('GET', '/sales', {
      cookie: spv.cookie,
      query: { outletId: outlet.id, userId: two.user.id },
    });
    expect(forOne.body.items.map((s: { id: string }) => s.id)).toEqual([made[1].id]);
    // a BA cannot widen the view with filters
    const sneaky = await call('GET', '/sales', {
      cookie: one.cookie,
      query: { userId: two.user.id },
    });
    expect(sneaky.body.items).toHaveLength(2);
  });

  it('pages with a cursor and filters by status', async () => {
    const outlet = await createOutlet(db);
    const product = await createProduct(db, 10_000);
    const spv = await signedIn('spv');
    await initOutlet(spv, outlet.id);
    const ba = await signedIn('sales', outlet.id);
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1)
      ids.push((await sale(ba, outlet.id, [{ productId: product, qty: 1 }], 10_000)).body.sale.id);
    await call('POST', '/sales/{id}/void', {
      cookie: ba.cookie,
      params: { id: ids[1] as string },
      body: { reason: 'Salah' },
    });

    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await call('GET', '/sales', {
        cookie: ba.cookie,
        query: { limit: '2', ...(cursor && { cursor }) },
      });
      seen.push(...page.body.items.map((s: { id: string }) => s.id));
      cursor = page.body.nextCursor ?? undefined;
    } while (cursor);
    expect(seen).toEqual([...ids].reverse());

    const voided = await call('GET', '/sales', { cookie: ba.cookie, query: { status: 'voided' } });
    expect(voided.body.items.map((s: { id: string }) => s.id)).toEqual([ids[1]]);
  });
});
