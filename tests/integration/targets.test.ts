import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { yearMonthOf } from '../../src/domain/dates';
import { newId } from '../../src/server/db/ids';
import {
  auditLog,
  notifications,
  salesOrderLines,
  salesOrders,
  stockRequestItems,
  stockRequests,
} from '../../src/server/db/schema';
import { getSummary } from '../../src/server/services/targets';
import { call, configureApi, makeUser, signIn, type TestUser } from './api-helpers';
import { createOutlet, createProduct, openConnections } from './helpers';

const { appDb: db } = openConnections();
beforeAll(configureApi);

type Signed = { user: TestUser; cookie: string };
async function signedIn(role: 'sales' | 'spv', outletId?: string): Promise<Signed> {
  const user = await makeUser(db, { role });
  const cookie = await signIn(user);
  if (outletId) await call('PUT', '/me/outlet', { cookie, body: { outletId } });
  return { user, cookie };
}

type Fixture = {
  userId: string;
  outletId: string;
  /** Instant the sale was made; its business date is derived in Jakarta time. */
  at: string;
  businessDate: string;
  productId: string;
  qty: number;
  unitPrice: number;
  discount: number;
  status?: 'completed' | 'voided';
  giftQty?: number;
};

let receipt = 0;
const nextReceipt = () => {
  receipt += 1;
  return String(receipt).padStart(5, '0');
};
/** Inserts a finished sale straight into the tables, so the date and status are exact. */
async function insertSale(f: Fixture, giftProductId?: string) {
  const orderId = newId();
  const subtotal = f.qty * f.unitPrice;
  const voided = f.status === 'voided';
  await db.insert(salesOrders).values({
    id: orderId,
    receiptNo: `FX-${f.businessDate.replaceAll('-', '')}-${nextReceipt()}-${orderId.slice(-6)}`,
    clientUuid: randomUUID(),
    outletId: f.outletId,
    createdBy: f.userId,
    occurredAt: new Date(f.at),
    businessDate: f.businessDate,
    status: voided ? 'voided' : 'completed',
    grossSubtotal: subtotal,
    discountTotal: f.discount,
    grandTotal: subtotal - f.discount,
    voidedAt: voided ? new Date(f.at) : null,
    voidedBy: voided ? f.userId : null,
    voidReason: voided ? 'fixture' : null,
  });
  const lineId = newId();
  await db.insert(salesOrderLines).values({
    id: lineId,
    orderId,
    productId: f.productId,
    skuCodeSnapshot: 'FX',
    productNameSnapshot: 'Fixture',
    qty: f.qty,
    unitPrice: f.unitPrice,
    lineSubtotal: subtotal,
    lineDiscount: f.discount,
    lineTotal: subtotal - f.discount,
  });
  if (f.giftQty && giftProductId) {
    await db.insert(salesOrderLines).values({
      id: newId(),
      orderId,
      productId: giftProductId,
      skuCodeSnapshot: 'GIFT',
      productNameSnapshot: 'Hadiah',
      qty: f.giftQty,
      unitPrice: 0,
      lineSubtotal: 0,
      lineDiscount: 0,
      lineTotal: 0,
      isGift: true,
    });
  }
  return { orderId, lineId };
}

async function insertReturn(input: {
  userId: string;
  outletId: string;
  orderId: string;
  lineId: string;
  productId: string;
  qty: number;
  condition: 'resalable' | 'damaged';
  refund: number;
  status: 'approved' | 'pending' | 'rejected';
  decidedAt: string;
}) {
  const id = newId();
  const decided = input.status !== 'pending';
  await db.insert(stockRequests).values({
    id,
    type: 'return',
    outletId: input.outletId,
    requestedBy: input.userId,
    status: input.status,
    decidedBy: decided ? input.userId : null,
    decidedAt: decided ? new Date(input.decidedAt) : null,
    decisionNote: input.status === 'rejected' ? 'fixture' : null,
  });
  await db.insert(stockRequestItems).values({
    id: newId(),
    requestId: id,
    productId: input.productId,
    requestedQty: input.qty,
    approvedQty: input.status === 'approved' ? input.qty : null,
    orderId: input.orderId,
    orderLineId: input.lineId,
    condition: input.condition,
    refundAmount: input.status === 'approved' ? input.refund : null,
  });
}

describe('achievement matches an independent computation', () => {
  it('handles month boundaries, voids, gifts, other BAs and returns approved in another month', async () => {
    const outlet = await createOutlet(db);
    const [p1, p2, gift] = [
      await createProduct(db),
      await createProduct(db),
      await createProduct(db),
    ];
    const ba = await makeUser(db);
    const other = await makeUser(db);
    const base = { userId: ba.id, outletId: outlet.id };

    // Jakarta is UTC+7: 16:59:59Z is 23:59:59 local, 17:00:01Z is 00:00:01 of the next day
    const aug31Last = await insertSale({
      ...base,
      at: '2026-08-31T16:59:59Z',
      businessDate: '2026-08-31',
      productId: p1,
      qty: 1,
      unitPrice: 100_000,
      discount: 0,
    });
    const sep1First = await insertSale(
      {
        ...base,
        at: '2026-08-31T17:00:01Z',
        businessDate: '2026-09-01',
        productId: p1,
        qty: 4,
        unitPrice: 50_000,
        discount: 20_000,
      },
      gift,
    );
    const sep30Last = await insertSale(
      {
        ...base,
        at: '2026-09-30T16:59:59Z',
        businessDate: '2026-09-30',
        productId: p2,
        qty: 3,
        unitPrice: 100_000,
        discount: 0,
        giftQty: 1,
      },
      gift,
    );
    const oct1First = await insertSale({
      ...base,
      at: '2026-09-30T17:00:01Z',
      businessDate: '2026-10-01',
      productId: p2,
      qty: 2,
      unitPrice: 200_000,
      discount: 0,
    });
    await insertSale({
      ...base,
      at: '2026-09-10T03:00:00Z',
      businessDate: '2026-09-10',
      productId: p2,
      qty: 1,
      unitPrice: 150_000,
      discount: 0,
      status: 'voided',
    });
    await insertSale({
      userId: other.id,
      outletId: outlet.id,
      at: '2026-09-10T03:00:00Z',
      businessDate: '2026-09-10',
      productId: p1,
      qty: 9,
      unitPrice: 10_000,
      discount: 0,
    });

    const ret = (
      o: { orderId: string; lineId: string },
      productId: string,
      extra: Partial<Parameters<typeof insertReturn>[0]>,
    ) =>
      insertReturn({
        ...base,
        ...o,
        productId,
        qty: 1,
        condition: 'resalable',
        refund: 0,
        status: 'approved',
        decidedAt: '2026-09-15T03:00:00Z',
        ...extra,
      });
    // reduces September: 1 resalable unit refunded 45.000 (the line paid 180.000 for 4)
    await ret(sep1First, p1, { refund: 45_000 });
    // damaged: refund counts, units do not
    await ret(sep1First, p1, {
      condition: 'damaged',
      refund: 30_000,
      decidedAt: '2026-09-20T03:00:00Z',
    });
    // approved at 23:59:59 on Aug 31 Jakarta and 00:00:00 Oct 1 Jakarta: not September
    await ret(sep1First, p1, { refund: 11_111, decidedAt: '2026-08-31T16:59:59Z' });
    await ret(sep30Last, p2, { refund: 22_222, decidedAt: '2026-09-30T17:00:00Z' });
    // never approved: ignored
    await ret(sep30Last, p2, { refund: 33_333, status: 'pending' });
    await ret(sep30Last, p2, { refund: 44_444, status: 'rejected' });
    void aug31Last;
    void oct1First;

    // Expected by hand from the fixtures:
    //   sales in September: 4 x 50.000 - 20.000 = 180.000 and 3 x 100.000 = 300.000 -> 480.000
    //   gross 200.000 + 300.000 = 500.000; units 4 + 3 = 7 (the gift unit is not sold)
    //   returns in September: 45.000 + 30.000 = 75.000; resalable units: 1
    const august = await getSummary(
      db,
      ba.id,
      '2026-08' as never,
      new Date('2026-09-20T05:00:00Z'),
    );
    const september = await getSummary(
      db,
      ba.id,
      '2026-09' as never,
      new Date('2026-09-20T05:00:00Z'),
    );
    const october = await getSummary(
      db,
      ba.id,
      '2026-10' as never,
      new Date('2026-10-20T05:00:00Z'),
    );

    expect(september.revenue.achieved).toBe(480_000 - 75_000);
    expect(september.revenue.gross).toBe(500_000);
    expect(september.qty.achieved).toBe(7 - 1);
    expect(september.orders).toBe(2);
    expect(august.revenue.achieved).toBe(100_000 - 11_111);
    expect(october.revenue.achieved).toBe(400_000 - 22_222);

    // The same numbers from one independent SQL statement written a different way.
    const rows = await db.execute<{ net: string; units: string }>(sql`
      with s as (
        select o.id, o.grand_total from sales_orders o
        where o.created_by = ${ba.id}::uuid and o.status = 'completed'
          and to_char(o.occurred_at at time zone 'Asia/Jakarta', 'YYYY-MM') = '2026-09'
      ),
      units as (
        select coalesce(sum(l.qty), 0) as n from sales_order_lines l
        where l.order_id in (select id from s) and l.is_gift = false
      ),
      back as (
        select coalesce(sum(i.refund_amount), 0) as refund,
               coalesce(sum(i.approved_qty) filter (where i.condition = 'resalable'), 0) as units
        from stock_requests r join stock_request_items i on i.request_id = r.id
        join sales_orders o on o.id = i.order_id
        where r.type = 'return' and r.status = 'approved' and o.created_by = ${ba.id}::uuid
          and to_char(r.decided_at at time zone 'Asia/Jakarta', 'YYYY-MM') = '2026-09'
      )
      select (select coalesce(sum(grand_total), 0) from s) - (select refund from back) as net,
             (select n from units) - (select units from back) as units`);
    expect(Number(rows[0]?.net)).toBe(september.revenue.achieved);
    expect(Number(rows[0]?.units)).toBe(september.qty.achieved);
  });

  it('computes per SKU achievement, pace and the daily amount needed', async () => {
    const outlet = await createOutlet(db);
    const [p1, p2] = [await createProduct(db), await createProduct(db)];
    const spv = await signedIn('spv');
    const ba = await makeUser(db);
    await insertSale({
      userId: ba.id,
      outletId: outlet.id,
      at: '2026-09-05T03:00:00Z',
      businessDate: '2026-09-05',
      productId: p1,
      qty: 5,
      unitPrice: 100_000,
      discount: 50_000,
    });
    await insertSale({
      userId: ba.id,
      outletId: outlet.id,
      at: '2026-09-06T03:00:00Z',
      businessDate: '2026-09-06',
      productId: p2,
      qty: 2,
      unitPrice: 200_000,
      discount: 0,
    });

    const saved = await call('PUT', '/targets', {
      cookie: spv.cookie,
      body: {
        month: '2026-09',
        rows: [
          {
            userId: ba.id,
            revenueTarget: 3_000_000,
            qtyTarget: 30,
            items: [
              { productId: p1, qtyTarget: 10, revenueTarget: 1_000_000 },
              { productId: p2, qtyTarget: 1, revenueTarget: null },
            ],
          },
        ],
      },
    });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);

    // 15 of 30 days elapsed on 15 September
    const summary = await getSummary(
      db,
      ba.id,
      '2026-09' as never,
      new Date('2026-09-15T05:00:00Z'),
    );
    expect(summary).toMatchObject({ set: true, orders: 2 });
    expect(summary.revenue).toMatchObject({ target: 3_000_000, achieved: 850_000, gross: 900_000 });
    expect(summary.revenue.pace).toMatchObject({
      projected: 1_700_000,
      status: 'behind',
      daysLeft: 15,
    });
    expect(summary.revenue.pace.requiredPerDay).toBe(Math.ceil((3_000_000 - 850_000) / 15));
    expect(summary.qty.achieved).toBe(7);
    const sku1 = summary.skus.find((s) => s.productId === p1);
    expect(sku1).toMatchObject({
      qtyTarget: 10,
      qtyAchieved: 5,
      qtyRemaining: 5,
      revenueAchieved: 450_000,
    });
    const sku2 = summary.skus.find((s) => s.productId === p2);
    expect(sku2).toMatchObject({ qtyRemaining: 0, revenueTarget: null });
  });
});

describe('targets API', () => {
  it('sets, lists and replaces targets with per SKU rows, and audits the change', async () => {
    const product = await createProduct(db);
    const spv = await signedIn('spv');
    const ba = await makeUser(db);
    const put = (items: unknown[], revenueTarget: number) =>
      call('PUT', '/targets', {
        cookie: spv.cookie,
        body: { month: '2027-03', rows: [{ userId: ba.id, revenueTarget, qtyTarget: 50, items }] },
      });
    expect(
      (await put([{ productId: product, qtyTarget: 5, revenueTarget: null }], 10_000_000)).status,
    ).toBe(200);
    expect((await put([], 12_000_000)).status).toBe(200); // replaced, items cleared

    const list = await call('GET', '/targets', { cookie: spv.cookie, query: { month: '2027-03' } });
    const row = list.body.rows.find((r: { userId: string }) => r.userId === ba.id);
    expect(row).toMatchObject({ set: true });
    expect(row.revenue.target).toBe(12_000_000);
    expect(row.skus).toHaveLength(0);
    // a BA with no target for the month is listed as "belum diisi"
    const unset = await call('GET', '/targets', {
      cookie: spv.cookie,
      query: { month: '2031-01' },
    });
    expect(unset.body.rows.every((r: { set: boolean }) => r.set === false)).toBe(true);

    const audits = await db.select().from(auditLog).where(eq(auditLog.action, 'target.set'));
    expect(audits.some((a) => (a.after as { userId?: string })?.userId === ba.id)).toBe(true);
  });

  it('refuses unknown users, inactive BAs, supervisors and duplicates', async () => {
    const spv = await signedIn('spv');
    const other = await makeUser(db, { role: 'spv' });
    const gone = await makeUser(db, { isActive: false });
    const row = (userId: string) => ({ userId, revenueTarget: 1, qtyTarget: 1, items: [] });
    for (const rows of [[row(randomUUID())], [row(other.id)], [row(gone.id)]]) {
      const res = await call('PUT', '/targets', {
        cookie: spv.cookie,
        body: { month: '2027-04', rows },
      });
      expect(res.body.code).toBe('VALIDATION_FAILED');
    }
    const ba = await makeUser(db);
    const dup = await call('PUT', '/targets', {
      cookie: spv.cookie,
      body: { month: '2027-04', rows: [row(ba.id), row(ba.id)] },
    });
    expect(dup.body.code).toBe('VALIDATION_FAILED');
    const bad = await call('PUT', '/targets', {
      cookie: spv.cookie,
      body: { month: '2027-13', rows: [row(ba.id)] },
    });
    expect(bad.body.code).toBe('VALIDATION_FAILED');
  });

  it('copies a month to another without touching targets that exist, unless asked', async () => {
    const product = await createProduct(db);
    const spv = await signedIn('spv');
    const [a, b] = [await makeUser(db), await makeUser(db)];
    const save = (month: string, userId: string, revenueTarget: number, items: unknown[] = []) =>
      call('PUT', '/targets', {
        cookie: spv.cookie,
        body: { month, rows: [{ userId, revenueTarget, qtyTarget: 10, items }] },
      });
    await save('2028-01', a.id, 5_000_000, [
      { productId: product, qtyTarget: 4, revenueTarget: null },
    ]);
    await save('2028-01', b.id, 6_000_000);
    await save('2028-02', b.id, 9_000_000); // already has a target

    const first = await call('POST', '/targets/copy', {
      cookie: spv.cookie,
      body: { fromMonth: '2028-01', toMonth: '2028-02' },
    });
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body.skipped).toBeGreaterThanOrEqual(1);
    const feb = (await call('GET', '/targets', { cookie: spv.cookie, query: { month: '2028-02' } }))
      .body.rows;
    const rowA = feb.find((r: { userId: string }) => r.userId === a.id);
    const rowB = feb.find((r: { userId: string }) => r.userId === b.id);
    expect(rowA.revenue.target).toBe(5_000_000);
    expect(rowA.skus).toHaveLength(1);
    expect(rowB.revenue.target).toBe(9_000_000);

    await call('POST', '/targets/copy', {
      cookie: spv.cookie,
      body: { fromMonth: '2028-01', toMonth: '2028-02', overwrite: true },
    });
    const again = (
      await call('GET', '/targets', { cookie: spv.cookie, query: { month: '2028-02' } })
    ).body.rows;
    expect(again.find((r: { userId: string }) => r.userId === b.id).revenue.target).toBe(6_000_000);

    const same = await call('POST', '/targets/copy', {
      cookie: spv.cookie,
      body: { fromMonth: '2028-01', toMonth: '2028-01' },
    });
    expect(same.body.code).toBe('VALIDATION_FAILED');
  });

  it('shows a BA only their own targets, and keeps the list to supervisors', async () => {
    const spv = await signedIn('spv');
    const ba = await signedIn('sales');
    const colleague = await signedIn('sales');
    await call('PUT', '/targets', {
      cookie: spv.cookie,
      body: {
        month: '2029-05',
        rows: [{ userId: ba.user.id, revenueTarget: 7_000_000, qtyTarget: 70, items: [] }],
      },
    });
    const mine = await call('GET', '/targets/me', {
      cookie: ba.cookie,
      query: { month: '2029-05' },
    });
    expect(mine.body.revenue.target).toBe(7_000_000);
    const theirs = await call('GET', '/targets/me', {
      cookie: colleague.cookie,
      query: { month: '2029-05' },
    });
    expect(theirs.body).toMatchObject({ set: false });
    expect(theirs.body.revenue.target).toBe(0);
    expect((await call('GET', '/targets', { cookie: ba.cookie })).status).toBe(403);
    expect(
      (await call('PUT', '/targets', { cookie: ba.cookie, body: { month: '2029-05', rows: [] } }))
        .status,
    ).toBe(403);
  });
});

describe('target milestones and the home', () => {
  it('announces 50, 80 and 100 percent once each, and the home shows today and the pace', async () => {
    const outlet = await createOutlet(db);
    const product = await createProduct(db, 10_000);
    const spv = await signedIn('spv');
    const list = await call('GET', '/stock', {
      cookie: spv.cookie,
      query: { outletId: outlet.id },
    });
    await call('POST', '/stock/opening', {
      cookie: spv.cookie,
      body: {
        outletId: outlet.id,
        counts: list.body.items.map((i: { productId: string }) => ({
          productId: i.productId,
          countedQty: 20,
        })),
      },
    });
    const ba = await signedIn('sales', outlet.id);
    const month = yearMonthOf(new Date());
    await call('PUT', '/targets', {
      cookie: spv.cookie,
      body: {
        month,
        rows: [
          {
            userId: ba.user.id,
            revenueTarget: 100_000,
            qtyTarget: 10,
            items: [{ productId: product, qtyTarget: 10, revenueTarget: null }],
          },
        ],
      },
    });

    const sell = (qty: number) =>
      call('POST', '/sales', {
        cookie: ba.cookie,
        body: {
          clientUuid: randomUUID(),
          outletId: outlet.id,
          lines: [{ productId: product, qty }],
          clientGrandTotal: qty * 10_000,
        },
      });
    const milestones = async () =>
      (await db.select().from(notifications).where(eq(notifications.userId, ba.user.id)))
        .filter((n) => n.type === 'target.milestone')
        .map((n) => (n.data as { threshold: number }).threshold)
        .sort((x, y) => x - y);

    expect((await sell(4)).status).toBe(201); // 40 %
    expect(await milestones()).toEqual([]);
    expect((await sell(2)).status).toBe(201); // 60 %
    expect(await milestones()).toEqual([50]);
    expect((await sell(1)).status).toBe(201); // 70 %, nothing new
    expect(await milestones()).toEqual([50]);
    expect((await sell(2)).status).toBe(201); // 90 %
    expect(await milestones()).toEqual([50, 80]);
    expect((await sell(5)).status).toBe(201); // 140 %
    expect(await milestones()).toEqual([50, 80, 100]);
    expect((await sell(1)).status).toBe(201); // already announced
    expect(await milestones()).toEqual([50, 80, 100]);

    const home = await call('GET', '/home', { cookie: ba.cookie });
    expect(home.status, JSON.stringify(home.body)).toBe(200);
    expect(home.body.today).toMatchObject({ revenue: 150_000, qty: 15, orders: 6 });
    expect(home.body.target.revenue).toMatchObject({ target: 100_000, achieved: 150_000 });
    expect(home.body.target.revenue.pace.status).toBe('on_track');
    expect(home.body.target.skus[0]).toMatchObject({
      qtyTarget: 10,
      qtyAchieved: 15,
      qtyRemaining: 0,
    });
    expect(home.body.outletName).toBe(`Outlet ${outlet.code}`);
  });

  it('works for a BA without a target, and needs an active outlet', async () => {
    const outlet = await createOutlet(db);
    const none = await signedIn('sales');
    expect((await call('GET', '/home', { cookie: none.cookie })).body.code).toBe(
      'OUTLET_NOT_ACTIVE',
    );
    const ba = await signedIn('sales', outlet.id);
    const home = await call('GET', '/home', { cookie: ba.cookie });
    expect(home.status).toBe(200);
    expect(home.body.target).toMatchObject({ set: false });
    expect(home.body.target.revenue.pace.status).toBe('no_target');
    expect(home.body.today).toMatchObject({ revenue: 0, qty: 0, orders: 0 });
  });
});
