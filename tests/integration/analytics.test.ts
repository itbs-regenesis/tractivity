import { eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import type { BusinessDate } from '../../src/domain/dates';
import { newId } from '../../src/server/db/ids';
import { outletSessions, outlets, promotions } from '../../src/server/db/schema';
import {
  anomalies,
  breakdown,
  heatmap,
  kpis,
  ledgerOf,
  overview,
  positions,
  promoPerformance,
  restockSuggestions,
} from '../../src/server/services/analytics';
import { call, configureApi, makeUser, signIn } from './api-helpers';
import { insertMovements, insertReturn, insertSale } from './fixtures';
import { createOutlet, createProduct, openConnections } from './helpers';

const { appDb: db } = openConnections();
beforeAll(configureApi);

const day = (text: string) => text as BusinessDate;
const NOON = (date: string) => `${date}T05:00:00Z`; // 12:00 in Jakarta

/** The scenario of the definitions test, built once and read by several tests. */
async function scenario() {
  const outlet = await createOutlet(db);
  const [p1, p2, gift] = [
    await createProduct(db, 100_000),
    await createProduct(db, 250_000),
    await createProduct(db, 5_000),
  ];
  const [a, b] = [await makeUser(db), await makeUser(db)];
  const owner = await makeUser(db, { role: 'spv' });
  const promoId = newId();
  await db.insert(promotions).values({
    id: promoId,
    name: 'Uji performa',
    type: 'PERCENT_OFF',
    // paused: it must not discount the sales of the test files that run after this one
    status: 'paused',
    params: { percent: '10' },
    startsAt: new Date('2026-01-01T00:00:00Z'),
    endsAt: new Date('2027-01-01T00:00:00Z'),
    createdBy: owner.id,
  });
  const base = { outletId: outlet.id };

  const s1 = await insertSale(db, {
    ...base,
    userId: a.id,
    at: NOON('2026-03-10'),
    productId: p1,
    qty: 2,
    unitPrice: 100_000,
    discount: 20_000,
    giftProductId: gift,
    giftQty: 1,
    promotionId: promoId,
  });
  const s2 = await insertSale(db, {
    ...base,
    userId: a.id,
    at: NOON('2026-03-11'),
    productId: p2,
    qty: 1,
    unitPrice: 250_000,
  });
  const s3 = await insertSale(db, {
    ...base,
    userId: b.id,
    at: NOON('2026-03-12'),
    productId: p1,
    qty: 3,
    unitPrice: 100_000,
  });
  await insertSale(db, {
    ...base,
    userId: b.id,
    at: NOON('2026-03-12'),
    productId: p2,
    qty: 1,
    unitPrice: 250_000,
    status: 'voided',
  });
  await insertSale(db, {
    ...base,
    userId: a.id,
    at: NOON('2026-03-17'),
    productId: p1,
    qty: 1,
    unitPrice: 100_000,
  }); // after
  await insertSale(db, {
    ...base,
    userId: a.id,
    at: NOON('2026-03-09'),
    productId: p1,
    qty: 1,
    unitPrice: 100_000,
    promotionId: promoId,
  }); // before

  const ret = (
    user: { id: string },
    order: { orderId: string; lineId: string },
    productId: string,
    extra: {
      decidedAt: string;
      condition: 'resalable' | 'damaged';
      refund: number;
      status?: 'approved' | 'pending' | 'rejected';
    },
  ) =>
    insertReturn(db, {
      ...base,
      userId: user.id,
      ...order,
      productId,
      qty: 1,
      status: 'approved',
      ...extra,
    });
  await ret(a, s1, p1, { decidedAt: NOON('2026-03-13'), condition: 'resalable', refund: 90_000 });
  await ret(b, s3, p1, { decidedAt: NOON('2026-03-14'), condition: 'damaged', refund: 100_000 });
  await ret(b, s3, p1, {
    decidedAt: NOON('2026-03-15'),
    condition: 'resalable',
    refund: 1_234,
    status: 'pending',
  });
  await ret(b, s3, p1, { decidedAt: NOON('2026-03-17'), condition: 'damaged', refund: 100_000 }); // after
  await ret(a, s2, p2, {
    decidedAt: '2026-03-09T16:59:59Z',
    condition: 'resalable',
    refund: 77_777,
  }); // 23:59:59 on the 9th
  await ret(b, s3, p1, { decidedAt: '2026-03-16T16:59:59Z', condition: 'damaged', refund: 5_000 }); // 23:59:59 on the 16th
  await ret(b, s3, p1, { decidedAt: '2026-03-16T17:00:00Z', condition: 'damaged', refund: 6_666 }); // 00:00:00 on the 17th

  return { outlet, p1, p2, gift, a, b, promoId };
}

const range = { from: day('2026-03-10'), to: day('2026-03-16') };

describe('the definitions of 4.10', () => {
  it('computes the KPIs by hand and by an independent SQL statement', async () => {
    const { outlet } = await scenario();
    const filter = { ...range, outletId: outlet.id };
    const k = await kpis(db, filter);

    // sales: s1 200.000 - 20.000, s2 250.000, s3 300.000; returns approved in the period:
    // 90.000 + 100.000 + 5.000; one resalable unit came back
    expect(k).toEqual({
      orders: 3,
      gross: 750_000,
      discount: 20_000,
      salesNet: 730_000,
      refunds: 195_000,
      netRevenue: 535_000,
      units: 6 - 1,
      giftUnits: 1,
      averageBasket: 178_333, // 535.000 / 3, half up
      discountBps: 267, // 20.000 / 750.000
    });

    // The same numbers written a different way: one statement, Jakarta dates through to_char.
    const rows = await db.execute<Record<string, string>>(sql`
      with s as (
        select * from sales_orders
        where outlet_id = ${outlet.id}::uuid and status <> 'voided'
          and to_char(occurred_at at time zone 'Asia/Jakarta', 'YYYY-MM-DD') between '2026-03-10' and '2026-03-16'
      ), l as (
        select sum(qty) filter (where not is_gift) as units, sum(qty) filter (where is_gift) as gifts
        from sales_order_lines where order_id in (select id from s)
      ), r as (
        select coalesce(sum(i.refund_amount), 0) as refund,
               coalesce(sum(i.approved_qty) filter (where i.condition = 'resalable'), 0) as back
        from stock_request_items i
        join stock_requests q on q.id = i.request_id
        join sales_orders o on o.id = i.order_id
        where q.type = 'return' and q.status = 'approved' and o.outlet_id = ${outlet.id}::uuid
          and to_char(q.decided_at at time zone 'Asia/Jakarta', 'YYYY-MM-DD') between '2026-03-10' and '2026-03-16'
      )
      select (select count(*) from s) as orders, (select sum(gross_subtotal) from s) as gross,
             (select sum(discount_total) from s) as discount, (select sum(grand_total) from s) as net,
             (select refund from r) as refund, (select units from l) - (select back from r) as units,
             (select gifts from l) as gifts`);
    const sqlRow = rows[0] as Record<string, string>;
    expect(Number(sqlRow.orders)).toBe(k.orders);
    expect(Number(sqlRow.gross)).toBe(k.gross);
    expect(Number(sqlRow.discount)).toBe(k.discount);
    expect(Number(sqlRow.net) - Number(sqlRow.refund)).toBe(k.netRevenue);
    expect(Number(sqlRow.units)).toBe(k.units);
    expect(Number(sqlRow.gifts)).toBe(k.giftUnits);
  });

  it('puts the period edges where Jakarta time puts them', async () => {
    const { outlet } = await scenario();
    const one = await kpis(db, {
      from: day('2026-03-16'),
      to: day('2026-03-16'),
      outletId: outlet.id,
    });
    // only the refund approved at 23:59:59 on the 16th; the one at 00:00:00 on the 17th is not here
    expect(one.refunds).toBe(5_000);
    const next = await kpis(db, {
      from: day('2026-03-17'),
      to: day('2026-03-17'),
      outletId: outlet.id,
    });
    expect(next.refunds).toBe(100_000 + 6_666);
    expect(next.orders).toBe(1);
  });

  it('compares with the equal period before', async () => {
    const { outlet } = await scenario();
    const o = await overview(db, { ...range, outletId: outlet.id });
    expect([o.previousFrom, o.previousTo]).toEqual(['2026-03-03', '2026-03-09']);
    // one sale of 100.000, minus the return approved at 23:59:59 on the 9th
    expect(o.previous.netRevenue).toBe(100_000 - 77_777);
    expect(o.previous.units).toBe(1 - 1);
    expect(o.current.netRevenue).toBe(535_000);
  });

  it('breaks down by BA, outlet, day and SKU, and every breakdown adds up to the KPI', async () => {
    const { outlet, a, b, p1, p2 } = await scenario();
    const filter = { ...range, outletId: outlet.id };
    const total = await kpis(db, filter);

    const byBa = await breakdown(db, filter, 'ba');
    const rowA = byBa.rows.find((r) => r.key === a.id);
    const rowB = byBa.rows.find((r) => r.key === b.id);
    expect(rowA).toMatchObject({
      orders: 2,
      gross: 450_000,
      discount: 20_000,
      refunds: 90_000,
      net: 340_000,
      units: 3 - 1,
    });
    expect(rowB).toMatchObject({
      orders: 1,
      gross: 300_000,
      refunds: 105_000,
      net: 195_000,
      units: 3,
    });

    const bySku = await breakdown(db, filter, 'sku');
    expect(bySku.rows.find((r) => r.key === p1)).toMatchObject({
      net: 285_000,
      units: 4,
      refunds: 195_000,
    });
    expect(bySku.rows.find((r) => r.key === p2)).toMatchObject({
      net: 250_000,
      units: 1,
      refunds: 0,
    });

    const byDay = await breakdown(db, filter, 'day');
    expect(byDay.rows.find((r) => r.key === '2026-03-10')).toMatchObject({
      net: 180_000,
      units: 2,
      orders: 1,
    });
    // a return is counted on the day it was approved
    expect(byDay.rows.find((r) => r.key === '2026-03-13')).toMatchObject({
      net: -90_000,
      units: -1,
      orders: 0,
    });

    const byOutlet = await breakdown(db, filter, 'outlet');
    expect(byOutlet.rows).toHaveLength(1);

    for (const view of [byBa, bySku, byDay, byOutlet]) {
      expect(view.rows.reduce((sum, r) => sum + r.net, 0)).toBe(total.netRevenue);
      expect(view.rows.reduce((sum, r) => sum + r.units, 0)).toBe(total.units);
    }
  });

  it('computes sell-through from the stock at the end of the period, and days of cover', async () => {
    const { outlet, p1, p2, a } = await scenario();
    // p1: 20 counted, 5 sold on the 10th, then 10 more arrive on the 20th (after the period)
    await insertMovements(db, {
      outletId: outlet.id,
      productId: p1,
      userId: a.id,
      rows: [
        { at: '2026-03-01T00:00:00Z', type: 'opening', delta: 20 },
        { at: NOON('2026-03-10'), type: 'sale', delta: -5 },
        { at: NOON('2026-03-20'), type: 'restock_in', delta: 10 },
      ],
    });
    await insertMovements(db, {
      outletId: outlet.id,
      productId: p2,
      userId: a.id,
      rows: [{ at: '2026-03-01T00:00:00Z', type: 'opening', delta: 5 }],
    });
    const filter = { ...range, outletId: outlet.id };

    const bySku = await breakdown(db, filter, 'sku');
    const r1 = bySku.rows.find((r) => r.key === p1);
    // 25 on hand now, 15 at the end of the 16th; units sold 4 (net of the resalable return)
    expect(r1).toMatchObject({ onHandEnd: 15, units: 4, sellThroughBps: 2_105 });
    // the 14 days ending on the 16th: 1 + 2 + 3 sold, 1 resalable returned = 5; 15 / (5 / 14) = 42 days
    expect(r1?.coverTenths).toBe(420);
    const r2 = bySku.rows.find((r) => r.key === p2);
    expect(r2).toMatchObject({ onHandEnd: 5, units: 1 });
    // the one unit of p2 sold in the window came back resalable on the 9th: no sales, infinite cover
    expect(r2?.coverTenths).toBeNull();

    const byOutlet = await breakdown(db, filter, 'outlet');
    expect(byOutlet.rows[0]).toMatchObject({ onHandEnd: 20, units: 5, sellThroughBps: 2_000 });
  });

  it('suggests restocks by cover and by threshold, at least 1, to reach 10 days', async () => {
    const outlet = await createOutlet(db);
    const spv = await makeUser(db, { role: 'spv' });
    await db
      .update(outlets)
      .set({ stockInitializedAt: new Date(), initializedBy: spv.id })
      .where(eq(outlets.id, outlet.id));
    const [thin, empty, fine] = [
      await createProduct(db),
      await createProduct(db),
      await createProduct(db),
    ];
    const seller = await makeUser(db);
    const sell = (productId: string, qty: number, date: string) =>
      insertSale(db, {
        outletId: outlet.id,
        userId: seller.id,
        at: NOON(date),
        productId,
        qty,
        unitPrice: 10_000,
      });
    await sell(thin, 28, '2026-03-12'); // 2 a day
    await sell(fine, 14, '2026-03-12'); // 1 a day
    await sell(thin, 5, '2026-02-01'); // outside the 14 day window: ignored
    for (const [productId, onHand] of [
      [thin, 3],
      [empty, 2],
      [fine, 10],
    ] as const) {
      await insertMovements(db, {
        outletId: outlet.id,
        productId,
        userId: spv.id,
        rows: [{ at: '2026-03-01T00:00:00Z', type: 'opening', delta: onHand }],
      });
    }

    const result = await restockSuggestions(db, day('2026-03-16'), outlet.id);
    const byProduct = new Map(result.items.map((i) => [i.productId, i]));
    // 3 on hand at 2 a day is 1.5 days of cover: needs 20 for 10 days, so 17
    expect(byProduct.get(thin)).toMatchObject({
      onHand: 3,
      unitsIn14Days: 28,
      suggestedQty: 17,
      coverTenths: 15,
    });
    // at the low stock threshold with no sales: at least 1
    expect(byProduct.get(empty)).toMatchObject({
      onHand: 2,
      unitsIn14Days: 0,
      suggestedQty: 1,
      coverTenths: null,
    });
    // 10 days of cover and above the threshold: nothing to do
    expect(byProduct.has(fine)).toBe(false);
    // most urgent first
    expect(result.items[0]?.productId).toBe(thin);
  });

  it('shows the hours and weekdays of sales in Jakarta time', async () => {
    const { outlet } = await scenario();
    const map = await heatmap(db, { ...range, outletId: outlet.id });
    // 2026-03-10 is a Tuesday: 12:00 in Jakarta (05:00 UTC)
    expect(map.cells).toEqual([
      { weekday: 2, hour: 12, orders: 1, net: 180_000 },
      { weekday: 3, hour: 12, orders: 1, net: 250_000 },
      { weekday: 4, hour: 12, orders: 1, net: 300_000 },
    ]);
  });

  it('measures a promotion against the period before', async () => {
    const { outlet, promoId } = await scenario();
    const result = await promoPerformance(db, { ...range, outletId: outlet.id });
    const row = result.rows.find((r) => r.promotionId === promoId);
    expect(row).toMatchObject({
      uses: 1,
      discountGiven: 20_000,
      revenueOfOrders: 180_000,
      promotedUnits: 2,
      previousPromotedUnits: 1,
    });
    const earlier = await promoPerformance(db, {
      from: day('2026-03-03'),
      to: day('2026-03-09'),
      outletId: outlet.id,
    });
    expect(earlier.rows.find((r) => r.promotionId === promoId)).toMatchObject({
      uses: 1,
      promotedUnits: 1,
    });
  });

  it('lists the ledger of one SKU with the balance after each movement', async () => {
    const { outlet, p1, a } = await scenario();
    await insertMovements(db, {
      outletId: outlet.id,
      productId: p1,
      userId: a.id,
      rows: [
        { at: '2026-03-01T00:00:00Z', type: 'opening', delta: 20 },
        { at: NOON('2026-03-10'), type: 'sale', delta: -5 },
        { at: NOON('2026-03-20'), type: 'restock_in', delta: 10 },
      ],
    });
    const first = await ledgerOf(db, { outletId: outlet.id, productId: p1, limit: 2 });
    expect(first.items.map((i) => [i.type, i.qtyDelta, i.balanceAfter])).toEqual([
      ['restock_in', 10, 25],
      ['sale', -5, 15],
    ]);
    expect(first.nextCursor).not.toBeNull();
    const rest = await ledgerOf(db, {
      outletId: outlet.id,
      productId: p1,
      limit: 2,
      cursor: first.nextCursor ?? undefined,
    });
    expect(rest.items.map((i) => [i.type, i.balanceAfter])).toEqual([['opening', 20]]);
    expect(rest.nextCursor).toBeNull();
  });
});

describe('the daily fact tables', () => {
  /** What the facts should say, computed straight from the sales tables. */
  async function expected(outletId: string) {
    const orders = await db.execute<Record<string, string>>(sql`
      select business_date::text as d, created_by::text as u, count(*) as n,
             sum(gross_subtotal) as gross, sum(discount_total) as discount, sum(grand_total) as net
      from sales_orders where outlet_id = ${outletId}::uuid and status = 'completed'
      group by 1, 2 order by 1, 2`);
    const lines = await db.execute<Record<string, string>>(sql`
      select o.business_date::text as d, o.created_by::text as u, l.product_id::text as p,
             coalesce(sum(l.qty) filter (where not l.is_gift), 0) as units,
             coalesce(sum(l.qty) filter (where l.is_gift), 0) as gifts,
             coalesce(sum(l.line_total), 0) as net
      from sales_order_lines l join sales_orders o on o.id = l.order_id
      where o.outlet_id = ${outletId}::uuid and o.status = 'completed'
      group by 1, 2, 3 order by 1, 2, 3`);
    return { orders, lines };
  }

  async function actual(outletId: string) {
    const orders = await db.execute<Record<string, string>>(sql`
      select business_date::text as d, user_id::text as u, orders as n, gross, discount, net
      from sales_daily_orders where outlet_id = ${outletId}::uuid and orders > 0 order by 1, 2`);
    const lines = await db.execute<Record<string, string>>(sql`
      select business_date::text as d, user_id::text as u, product_id::text as p, units,
             gift_units as gifts, net
      from sales_daily_lines
      where outlet_id = ${outletId}::uuid and (units > 0 or gift_units > 0 or net <> 0) order by 1, 2, 3`);
    return { orders, lines };
  }

  // counts come back as numbers or as strings depending on the column type: compare as numbers
  const plain = (rows: Array<Record<string, unknown>>) =>
    rows.map((r) =>
      Object.fromEntries(
        Object.entries(r).map(([key, value]) => [
          key,
          ['d', 'u', 'p'].includes(key) ? value : Number(value),
        ]),
      ),
    );

  it('always equal what the sales tables say, through inserts and a void', async () => {
    const { outlet, a } = await scenario();
    expect(plain((await actual(outlet.id)).orders)).toEqual(
      plain((await expected(outlet.id)).orders),
    );
    expect(plain((await actual(outlet.id)).lines)).toEqual(
      plain((await expected(outlet.id)).lines),
    );

    // void a completed sale the way the application does: the status change the trigger allows
    const [victim] = await db.execute<{ id: string }>(sql`
      select id::text from sales_orders
      where outlet_id = ${outlet.id}::uuid and status = 'completed' and created_by = ${a.id}::uuid
      order by business_date limit 1`);
    await db.execute(sql`
      update sales_orders set status = 'voided', voided_at = now(), voided_by = ${a.id}::uuid,
             void_reason = 'uji fakta harian' where id = ${victim?.id}::uuid`);
    expect(plain((await actual(outlet.id)).orders)).toEqual(
      plain((await expected(outlet.id)).orders),
    );
    expect(plain((await actual(outlet.id)).lines)).toEqual(
      plain((await expected(outlet.id)).lines),
    );
  });
});

describe('anomaly flags and live panels', () => {
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();

  it('flags each kind of anomaly of 3.3', async () => {
    const outlet = await createOutlet(db);
    const product = await createProduct(db, 10_000);
    const [discounter, voider, idle, big] = [
      await makeUser(db),
      await makeUser(db),
      await makeUser(db),
      await makeUser(db),
    ];

    for (let i = 0; i < 6; i += 1) {
      await insertSale(db, {
        outletId: outlet.id,
        userId: discounter.id,
        at: hoursAgo(2 + i),
        productId: product,
        qty: 1,
        unitPrice: 10_000,
        discount: 6_000,
      });
    }
    for (let i = 0; i < 3; i += 1) {
      await insertSale(db, {
        outletId: outlet.id,
        userId: voider.id,
        at: hoursAgo(5 + i),
        productId: product,
        qty: 1,
        unitPrice: 10_000,
        status: 'voided',
        voidedAt: hoursAgo(1),
      });
    }
    // big enough to dwarf everything the other test files left in this database: the team's
    // discount ratio and the average basket are global, so a small sale could not stand out
    const bigSale = await insertSale(db, {
      outletId: outlet.id,
      userId: big.id,
      at: hoursAgo(1),
      productId: product,
      qty: 500,
      unitPrice: 100_000_000,
    });
    const adjuster = await makeUser(db, { role: 'spv' });
    await insertMovements(db, {
      outletId: outlet.id,
      productId: product,
      userId: adjuster.id,
      rows: [
        { at: hoursAgo(30), type: 'opening', delta: 50 },
        // newest of all: the panel shows the latest ten, and other test files add adjustments too
        { at: hoursAgo(0), type: 'adjustment', delta: -7 },
      ],
    });
    const uncounted = await createOutlet(db);

    const flags = await anomalies(db, new Date());
    const has = (kind: string, subjectId: string) =>
      flags.some((f) => f.kind === kind && f.subjectId === subjectId);
    expect(has('high_discount', discounter.id)).toBe(true);
    expect(has('repeated_voids', voider.id)).toBe(true);
    expect(has('inactive_ba', idle.id)).toBe(true);
    expect(has('large_basket', bigSale.orderId)).toBe(true);
    const adjustments = flags.filter((f) => f.kind === 'large_adjustment');
    expect(
      adjustments.some((f) => f.subjectName.includes(outlet.code) && f.value === 7),
      JSON.stringify({ code: outlet.code, adjustments }),
    ).toBe(true);
    expect(has('outlet_not_initialized', uncounted.id)).toBe(true);
    // a BA who sold today is not inactive
    expect(has('inactive_ba', discounter.id)).toBe(false);
  });

  it("says where each BA is today, and treats yesterday's session as ended", async () => {
    const outlet = await createOutlet(db);
    const [here, yesterday] = [await makeUser(db), await makeUser(db)];
    await db
      .insert(outletSessions)
      .values({ id: newId(), userId: here.id, outletId: outlet.id, startedAt: new Date() });
    await db.insert(outletSessions).values({
      id: newId(),
      userId: yesterday.id,
      outletId: outlet.id,
      startedAt: new Date(Date.now() - 2 * 86_400_000),
    });

    const list = await positions(db, new Date());
    const a = list.find((p) => p.userId === here.id);
    expect(a).toMatchObject({ outletId: outlet.id, outletName: `Outlet ${outlet.code}` });
    expect(a?.lastActivityAt).not.toBeNull();
    const b = list.find((p) => p.userId === yesterday.id);
    expect(b).toMatchObject({ outletId: null, outletName: null, idle: false });
  });

  it('serves the supervisor only, and returns the documented shapes', async () => {
    const spv = await makeUser(db, { role: 'spv' });
    const ba = await makeUser(db);
    const spvCookie = await signIn(spv);
    const baCookie = await signIn(ba);
    const paths = [
      '/analytics/overview',
      '/analytics/stock-matrix',
      '/analytics/restock',
      '/analytics/live',
      '/analytics/heatmap',
      '/analytics/promotions',
    ];
    for (const path of paths) {
      const denied = await call('GET', path, { cookie: baCookie });
      expect(denied.status, path).toBe(403);
      const ok = await call('GET', path, { cookie: spvCookie });
      expect(ok.status, `${path} ${JSON.stringify(ok.body)}`).toBe(200);
    }
    const breakdownResult = await call('GET', '/analytics/breakdown', {
      cookie: spvCookie,
      query: { dimension: 'sku' },
    });
    expect(breakdownResult.status).toBe(200);
    expect(
      (
        await call('GET', '/analytics/breakdown', {
          cookie: spvCookie,
          query: { dimension: 'nope' },
        })
      ).body.code,
    ).toBe('VALIDATION_FAILED');
  });
});
