import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { newId } from '../../src/server/db/ids';
import {
  auditLog,
  notifications,
  promotions,
  stockMovements,
  stockRequestItems,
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

async function initOutlet(spv: Signed, outletId: string, counts: Record<string, number> = {}) {
  const list = await call('GET', '/stock', { cookie: spv.cookie, query: { outletId } });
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
}

async function onHand(outletId: string, productId: string): Promise<number> {
  const rows = await db.execute<{ q: number }>(
    sql`select qty_on_hand as q from stock_balances where outlet_id = ${outletId} and product_id = ${productId}`,
  );
  return Number(rows[0]?.q ?? 0);
}

async function sell(
  ba: Signed,
  outletId: string,
  lines: Array<{ productId: string; qty: number }>,
  total: number,
) {
  const res = await call('POST', '/sales', {
    cookie: ba.cookie,
    body: { clientUuid: randomUUID(), outletId, lines, clientGrandTotal: total },
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.sale as {
    id: string;
    lines: Array<{ id: string; productId: string; lineTotal: number }>;
  };
}

/** An outlet counted at 6 per SKU (earlier tests' products included), a supervisor and a BA there. */
async function shop(counts: Record<string, number> = {}) {
  const outlet = await createOutlet(db);
  const spv = await signedIn('spv');
  await initOutlet(spv, outlet.id, counts);
  const ba = await signedIn('sales', outlet.id);
  return { outlet, spv, ba };
}

const notificationsOf = async (cookie: string) =>
  (await call('GET', '/notifications', { cookie })).body.items as Array<{
    type: string;
    title: string;
    body: string;
    readAt: string | null;
    data: Record<string, unknown>;
  }>;

describe('restock: request, approval with edits, receipt', () => {
  it('runs the whole flow and keeps the ledger reconciled', async () => {
    const product = await createProduct(db, 50_000);
    const other = await createProduct(db, 20_000);
    const { outlet, spv, ba } = await shop({ [product]: 2, [other]: 2 });

    const created = await call('POST', '/requests', {
      cookie: ba.cookie,
      body: {
        type: 'restock',
        items: [
          { productId: product, qty: 10 },
          { productId: other, qty: 4 },
        ],
        note: 'Stok menipis',
      },
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const request = created.body;
    expect(request).toMatchObject({ type: 'restock', status: 'pending', outletId: outlet.id });

    // the supervisors are told, the BA is not (yet)
    const spvInbox = await notificationsOf(spv.cookie);
    expect(
      spvInbox.some((n) => n.type === 'request.created' && n.data.requestId === request.id),
    ).toBe(true);

    // the supervisor edits one quantity down and approves
    const itemA = request.items.find((i: { productId: string }) => i.productId === product);
    const itemB = request.items.find((i: { productId: string }) => i.productId === other);
    const approved = await call('POST', '/requests/{id}/approve', {
      cookie: spv.cookie,
      params: { id: request.id },
      body: { items: [{ itemId: itemA.id, approvedQty: 8 }] },
    });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(approved.body.status).toBe('approved');
    expect(approved.body.items.find((i: { id: string }) => i.id === itemA.id).approvedQty).toBe(8);
    expect(approved.body.items.find((i: { id: string }) => i.id === itemB.id).approvedQty).toBe(4);
    expect(await onHand(outlet.id, product)).toBe(2); // nothing arrives before "Terima barang"

    const baInbox = await notificationsOf(ba.cookie);
    expect(baInbox.some((n) => n.type === 'request.approved')).toBe(true);

    // the BA confirms what really came: one SKU short
    const received = await call('POST', '/requests/{id}/receive', {
      cookie: ba.cookie,
      params: { id: request.id },
      body: {
        items: [
          { itemId: itemA.id, receivedQty: 7 },
          { itemId: itemB.id, receivedQty: 4 },
        ],
      },
    });
    expect(received.status, JSON.stringify(received.body)).toBe(200);
    expect(received.body.status).toBe('received');
    expect(await onHand(outlet.id, product)).toBe(9);
    expect(await onHand(outlet.id, other)).toBe(6);

    // the difference is visible to the supervisor
    const detail = await call('GET', '/requests/{id}', {
      cookie: spv.cookie,
      params: { id: request.id },
    });
    const a = detail.body.items.find((i: { id: string }) => i.id === itemA.id);
    expect([a.requestedQty, a.approvedQty, a.receivedQty]).toEqual([10, 8, 7]);
    const spvInbox2 = await notificationsOf(spv.cookie);
    expect(spvInbox2.find((n) => n.type === 'request.received')?.data.differs).toBe(true);

    const movements = await db
      .select()
      .from(stockMovements)
      .where(and(eq(stockMovements.refId, request.id), eq(stockMovements.type, 'restock_in')));
    expect(movements.map((m) => m.qtyDelta).sort()).toEqual([4, 7]);
    expect((await reconcile(db, { outletIds: [outlet.id] })).drift).toEqual([]);

    // a second receipt would double the stock: refused
    const again = await call('POST', '/requests/{id}/receive', {
      cookie: ba.cookie,
      params: { id: request.id },
      body: {
        items: [
          { itemId: itemA.id, receivedQty: 7 },
          { itemId: itemB.id, receivedQty: 4 },
        ],
      },
    });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('REQUEST_STATE');
    expect(await onHand(outlet.id, product)).toBe(9);
  });

  it('needs an initialized outlet, active products, and no duplicates', async () => {
    const outlet = await createOutlet(db);
    const product = await createProduct(db);
    const ba = await signedIn('sales', outlet.id);
    const early = await call('POST', '/requests', {
      cookie: ba.cookie,
      body: { type: 'restock', items: [{ productId: product, qty: 2 }] },
    });
    expect(early.body.code).toBe('OUTLET_NOT_INITIALIZED');

    const spv = await signedIn('spv');
    await initOutlet(spv, outlet.id);
    const dup = await call('POST', '/requests', {
      cookie: ba.cookie,
      body: {
        type: 'restock',
        items: [
          { productId: product, qty: 1 },
          { productId: product, qty: 2 },
        ],
      },
    });
    expect(dup.body.code).toBe('VALIDATION_FAILED');
    const nobody = await signedIn('sales');
    const noOutlet = await call('POST', '/requests', {
      cookie: nobody.cookie,
      body: { type: 'restock', items: [{ productId: product, qty: 1 }] },
    });
    expect(noOutlet.body.code).toBe('OUTLET_NOT_ACTIVE');
  });

  it('rejects with a reason, tells the BA, and cannot be decided twice', async () => {
    const product = await createProduct(db);
    const { spv, ba } = await shop();
    const req = (
      await call('POST', '/requests', {
        cookie: ba.cookie,
        body: { type: 'restock', items: [{ productId: product, qty: 3 }] },
      })
    ).body;

    const noReason = await call('POST', '/requests/{id}/reject', {
      cookie: spv.cookie,
      params: { id: req.id },
      body: { reason: ' ' },
    });
    expect(noReason.body.code).toBe('VALIDATION_FAILED');
    const rejected = await call('POST', '/requests/{id}/reject', {
      cookie: spv.cookie,
      params: { id: req.id },
      body: { reason: 'Stok gudang kosong' },
    });
    expect(rejected.status).toBe(200);
    expect(rejected.body).toMatchObject({ status: 'rejected', decisionNote: 'Stok gudang kosong' });
    expect((await notificationsOf(ba.cookie))[0]?.body).toBe('Stok gudang kosong');

    for (const action of ['approve', 'reject'] as const) {
      const late = await call('POST', `/requests/{id}/${action}`, {
        cookie: spv.cookie,
        params: { id: req.id },
        body: action === 'reject' ? { reason: 'Lagi' } : {},
      });
      expect(late.body.code).toBe('REQUEST_STATE');
    }
  });

  it('approves all zero quantities only as a rejection', async () => {
    const product = await createProduct(db);
    const { spv, ba } = await shop();
    const req = (
      await call('POST', '/requests', {
        cookie: ba.cookie,
        body: { type: 'restock', items: [{ productId: product, qty: 3 }] },
      })
    ).body;
    const zero = await call('POST', '/requests/{id}/approve', {
      cookie: spv.cookie,
      params: { id: req.id },
      body: { items: [{ itemId: req.items[0].id, approvedQty: 0 }] },
    });
    expect(zero.body.code).toBe('VALIDATION_FAILED');
    expect(
      (await call('GET', '/requests/{id}', { cookie: spv.cookie, params: { id: req.id } })).body
        .status,
    ).toBe('pending');
  });

  it('lets the BA withdraw a pending request, and only theirs', async () => {
    const product = await createProduct(db);
    const { outlet, spv, ba } = await shop();
    const colleague = await signedIn('sales', outlet.id);
    const req = (
      await call('POST', '/requests', {
        cookie: ba.cookie,
        body: { type: 'restock', items: [{ productId: product, qty: 3 }] },
      })
    ).body;
    expect(
      (
        await call('POST', '/requests/{id}/cancel', {
          cookie: colleague.cookie,
          params: { id: req.id },
        })
      ).status,
    ).toBe(404);
    const cancelled = await call('POST', '/requests/{id}/cancel', {
      cookie: ba.cookie,
      params: { id: req.id },
    });
    expect(cancelled.body.status).toBe('cancelled');
    expect(
      (
        await call('POST', '/requests/{id}/approve', {
          cookie: spv.cookie,
          params: { id: req.id },
          body: {},
        })
      ).body.code,
    ).toBe('REQUEST_STATE');
  });

  it('hides requests of one BA from another, while a supervisor sees all', async () => {
    const product = await createProduct(db);
    const { outlet, spv, ba } = await shop();
    const colleague = await signedIn('sales', outlet.id);
    const req = (
      await call('POST', '/requests', {
        cookie: ba.cookie,
        body: { type: 'restock', items: [{ productId: product, qty: 3 }] },
      })
    ).body;
    expect(
      (await call('GET', '/requests/{id}', { cookie: colleague.cookie, params: { id: req.id } }))
        .status,
    ).toBe(404);
    expect((await call('GET', '/requests', { cookie: colleague.cookie })).body.items).toHaveLength(
      0,
    );
    expect(
      (await call('GET', '/requests', { cookie: spv.cookie, query: { outletId: outlet.id } })).body
        .items,
    ).toHaveLength(1);
    expect(
      (
        await call('POST', '/requests/{id}/approve', {
          cookie: ba.cookie,
          params: { id: req.id },
          body: {},
        })
      ).status,
    ).toBe(403);
  });

  it('lets exactly one of two concurrent approvals through', async () => {
    const product = await createProduct(db);
    const { spv, ba } = await shop();
    const req = (
      await call('POST', '/requests', {
        cookie: ba.cookie,
        body: { type: 'restock', items: [{ productId: product, qty: 3 }] },
      })
    ).body;
    const results = await Promise.all(
      [1, 2, 3].map(() =>
        call('POST', '/requests/{id}/approve', {
          cookie: spv.cookie,
          params: { id: req.id },
          body: {},
        }),
      ),
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.body.code === 'REQUEST_STATE')).toHaveLength(2);
  });
});

describe('adjustment', () => {
  it('computes the change against the balance at approval time', async () => {
    const product = await createProduct(db, 10_000);
    const { outlet, spv, ba } = await shop({ [product]: 6 });
    const req = (
      await call('POST', '/requests', {
        cookie: ba.cookie,
        body: {
          type: 'adjustment',
          items: [{ productId: product, countedQty: 4, reason: 'rusak' }],
          note: 'Dua botol pecah',
        },
      })
    ).body;
    expect(req.items[0]).toMatchObject({ countedQty: 4, currentOnHand: 6, delta: -2 });

    // a sale lands before the supervisor looks: the balance is 5 now, so the change is -1
    await sell(ba, outlet.id, [{ productId: product, qty: 1 }], 10_000);
    const pending = await call('GET', '/requests/{id}', {
      cookie: spv.cookie,
      params: { id: req.id },
    });
    expect(pending.body.items[0]).toMatchObject({ currentOnHand: 5, delta: -1 });

    const approved = await call('POST', '/requests/{id}/approve', {
      cookie: spv.cookie,
      params: { id: req.id },
      body: {},
    });
    expect(approved.status).toBe(200);
    expect(await onHand(outlet.id, product)).toBe(4);
    const [movement] = await db
      .select()
      .from(stockMovements)
      .where(and(eq(stockMovements.refId, req.id), eq(stockMovements.type, 'adjustment')));
    expect(movement).toMatchObject({ qtyDelta: -1 });
    expect(movement?.reason).toBe('rusak: Dua botol pecah');
    expect((await reconcile(db, { outletIds: [outlet.id] })).drift).toEqual([]);
  });

  it('posts nothing when the count already matches, and accepts a count above the balance', async () => {
    const [a, b] = [await createProduct(db), await createProduct(db)];
    const { outlet, spv, ba } = await shop({ [a]: 6, [b]: 1 });
    const req = (
      await call('POST', '/requests', {
        cookie: ba.cookie,
        body: {
          type: 'adjustment',
          items: [
            { productId: a, countedQty: 6, reason: 'salah hitung' },
            { productId: b, countedQty: 3, reason: 'salah hitung' },
          ],
        },
      })
    ).body;
    await call('POST', '/requests/{id}/approve', {
      cookie: spv.cookie,
      params: { id: req.id },
      body: {},
    });
    expect(await onHand(outlet.id, a)).toBe(6);
    expect(await onHand(outlet.id, b)).toBe(3);
    const movements = await db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.refId, req.id));
    expect(movements).toHaveLength(1);
  });

  it('only accepts the listed reasons', async () => {
    const product = await createProduct(db);
    const { ba } = await shop();
    const res = await call('POST', '/requests', {
      cookie: ba.cookie,
      body: { type: 'adjustment', items: [{ productId: product, countedQty: 1, reason: 'iseng' }] },
    });
    expect(res.body.code).toBe('VALIDATION_FAILED');
  });
});

describe('void after the window', () => {
  it('voids the sale when the supervisor approves, and not before', async () => {
    const product = await createProduct(db, 40_000);
    const { outlet, spv, ba } = await shop({ [product]: 6 });
    const saleDoc = await sell(ba, outlet.id, [{ productId: product, qty: 2 }], 80_000);
    expect(await onHand(outlet.id, product)).toBe(4);

    const req = await call('POST', '/requests', {
      cookie: ba.cookie,
      body: { type: 'void', orderId: saleDoc.id, reason: 'Salah catat produk' },
    });
    expect(req.status, JSON.stringify(req.body)).toBe(201);
    expect(req.body.receiptNo).toBeTruthy();
    expect(
      (await call('GET', '/sales/{id}', { cookie: ba.cookie, params: { id: saleDoc.id } })).body
        .status,
    ).toBe('completed');

    const dup = await call('POST', '/requests', {
      cookie: ba.cookie,
      body: { type: 'void', orderId: saleDoc.id, reason: 'Sekali lagi' },
    });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('CONFLICT');

    const approved = await call('POST', '/requests/{id}/approve', {
      cookie: spv.cookie,
      params: { id: req.body.id },
      body: {},
    });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    const sale = (
      await call('GET', '/sales/{id}', { cookie: ba.cookie, params: { id: saleDoc.id } })
    ).body;
    expect(sale).toMatchObject({ status: 'voided' });
    expect(sale.voidReason).toContain('Salah catat produk');
    expect(await onHand(outlet.id, product)).toBe(6);
    expect((await reconcile(db, { outletIds: [outlet.id] })).drift).toEqual([]);
  });

  it("leaves the sale alone when rejected, and refuses someone else's sale", async () => {
    const product = await createProduct(db, 40_000);
    const { outlet, spv, ba } = await shop({ [product]: 6 });
    const colleague = await signedIn('sales', outlet.id);
    const saleDoc = await sell(ba, outlet.id, [{ productId: product, qty: 1 }], 40_000);
    const foreign = await call('POST', '/requests', {
      cookie: colleague.cookie,
      body: { type: 'void', orderId: saleDoc.id, reason: 'Bukan punyaku' },
    });
    expect(foreign.status).toBe(404);

    const req = (
      await call('POST', '/requests', {
        cookie: ba.cookie,
        body: { type: 'void', orderId: saleDoc.id, reason: 'Pembeli batal' },
      })
    ).body;
    await call('POST', '/requests/{id}/reject', {
      cookie: spv.cookie,
      params: { id: req.id },
      body: { reason: 'Nota sudah dibayar' },
    });
    expect(
      (await call('GET', '/sales/{id}', { cookie: ba.cookie, params: { id: saleDoc.id } })).body
        .status,
    ).toBe('completed');
    expect(await onHand(outlet.id, product)).toBe(5);
  });
});

describe('returns', () => {
  async function discountedSale() {
    // 3 units at 1.000 with a 100 basket discount: the line is paid 2.900, which does not divide by 3
    const product = await createProduct(db, 1_000);
    const promoId = newId();
    const owner = await makeUser(db, { role: 'spv' });
    await db.insert(promotions).values({
      id: promoId,
      name: 'Uji retur',
      type: 'BASKET_AMOUNT',
      status: 'active',
      params: { amount: 100, minSubtotal: 0 },
      startsAt: new Date(Date.now() - 3_600_000),
      endsAt: new Date(Date.now() + 86_400_000),
      allOutlets: false,
      createdBy: owner.id,
    });
    const ctx = await shop({ [product]: 6 });
    await db.execute(
      sql`insert into promotion_outlets (promotion_id, outlet_id) values (${promoId}, ${ctx.outlet.id})`,
    );
    const saleDoc = await sell(ctx.ba, ctx.outlet.id, [{ productId: product, qty: 3 }], 2_900);
    return { ...ctx, product, promoId, saleDoc, lineId: saleDoc.lines[0]?.id as string };
  }

  it('refunds the net price paid, posts return_in only for resalable units, and tracks what is left', async () => {
    const { outlet, spv, ba, product, promoId, saleDoc, lineId } = await discountedSale();
    expect(await onHand(outlet.id, product)).toBe(3);

    const first = (
      await call('POST', '/requests', {
        cookie: ba.cookie,
        body: {
          type: 'return',
          orderId: saleDoc.id,
          items: [{ orderLineId: lineId, qty: 1, condition: 'resalable' }],
        },
      })
    ).body;
    const ok = await call('POST', '/requests/{id}/approve', {
      cookie: spv.cookie,
      params: { id: first.id },
      body: {},
    });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body.items[0]).toMatchObject({ approvedQty: 1, refundAmount: 967 });
    expect(await onHand(outlet.id, product)).toBe(4);

    // a damaged unit: refunded, but nothing goes back on the shelf
    const second = (
      await call('POST', '/requests', {
        cookie: ba.cookie,
        body: {
          type: 'return',
          orderId: saleDoc.id,
          items: [{ orderLineId: lineId, qty: 1, condition: 'damaged' }],
        },
      })
    ).body;
    const damaged = await call('POST', '/requests/{id}/approve', {
      cookie: spv.cookie,
      params: { id: second.id },
      body: {},
    });
    expect(damaged.body.items[0]).toMatchObject({ approvedQty: 1, refundAmount: 966 });
    expect(await onHand(outlet.id, product)).toBe(4);

    // one unit is left to return; asking for two is refused with the number that is left
    const tooMany = await call('POST', '/requests', {
      cookie: ba.cookie,
      body: {
        type: 'return',
        orderId: saleDoc.id,
        items: [{ orderLineId: lineId, qty: 2, condition: 'resalable' }],
      },
    });
    expect(tooMany.status).toBe(409);
    expect(tooMany.body.code).toBe('RETURN_EXCEEDS_SOLD');
    expect(tooMany.body.details.available).toBe(1);

    const last = (
      await call('POST', '/requests', {
        cookie: ba.cookie,
        body: {
          type: 'return',
          orderId: saleDoc.id,
          items: [{ orderLineId: lineId, qty: 1, condition: 'resalable' }],
        },
      })
    ).body;
    const done = await call('POST', '/requests/{id}/approve', {
      cookie: spv.cookie,
      params: { id: last.id },
      body: {},
    });
    // the three refunds add up to exactly what the line paid
    expect(done.body.items[0].refundAmount).toBe(967);
    const refunds = await db
      .select({ amount: stockRequestItems.refundAmount })
      .from(stockRequestItems)
      .where(eq(stockRequestItems.orderId, saleDoc.id));
    expect(refunds.reduce((sum, r) => sum + (r.amount ?? 0), 0)).toBe(2_900);
    expect((await reconcile(db, { outletIds: [outlet.id] })).drift).toEqual([]);

    // the sale had returns, so it can no longer be voided as a whole
    const voidIt = await call('POST', '/sales/{id}/void', {
      cookie: spv.cookie,
      params: { id: saleDoc.id },
      body: { reason: 'Koreksi' },
    });
    expect(voidIt.status).toBe(409);
    expect(voidIt.body.details.reason).toBe('has_returns');
    await db.update(promotions).set({ status: 'paused' }).where(eq(promotions.id, promoId));
  });

  it('lets the supervisor accept fewer units than requested, but not more', async () => {
    const { spv, ba, saleDoc, lineId, promoId } = await discountedSale();
    const req = (
      await call('POST', '/requests', {
        cookie: ba.cookie,
        body: {
          type: 'return',
          orderId: saleDoc.id,
          items: [{ orderLineId: lineId, qty: 2, condition: 'resalable' }],
        },
      })
    ).body;
    const more = await call('POST', '/requests/{id}/approve', {
      cookie: spv.cookie,
      params: { id: req.id },
      body: { items: [{ itemId: req.items[0].id, approvedQty: 3 }] },
    });
    expect(more.body.code).toBe('VALIDATION_FAILED');
    const fewer = await call('POST', '/requests/{id}/approve', {
      cookie: spv.cookie,
      params: { id: req.id },
      body: { items: [{ itemId: req.items[0].id, approvedQty: 1 }] },
    });
    expect(fewer.body.items[0]).toMatchObject({
      requestedQty: 2,
      approvedQty: 1,
      refundAmount: 967,
    });
    await db.update(promotions).set({ status: 'paused' }).where(eq(promotions.id, promoId));
  });

  it('reserves units while a return is pending, and frees them when it is rejected', async () => {
    const { spv, ba, saleDoc, lineId, promoId } = await discountedSale();
    const body = (qty: number) => ({
      type: 'return',
      orderId: saleDoc.id,
      items: [{ orderLineId: lineId, qty, condition: 'resalable' }],
    });
    const pending = (await call('POST', '/requests', { cookie: ba.cookie, body: body(3) })).body;
    const blocked = await call('POST', '/requests', { cookie: ba.cookie, body: body(1) });
    expect(blocked.body.code).toBe('RETURN_EXCEEDS_SOLD');
    await call('POST', '/requests/{id}/reject', {
      cookie: spv.cookie,
      params: { id: pending.id },
      body: { reason: 'Barang tidak dari sini' },
    });
    expect((await call('POST', '/requests', { cookie: ba.cookie, body: body(1) })).status).toBe(
      201,
    );
    await db.update(promotions).set({ status: 'paused' }).where(eq(promotions.id, promoId));
  });

  it('refuses gift lines and voided sales', async () => {
    const product = await createProduct(db, 100_000);
    const gift = await createProduct(db, 5_000);
    const owner = await makeUser(db, { role: 'spv' });
    const promoId = newId();
    await db.insert(promotions).values({
      id: promoId,
      name: 'Uji hadiah retur',
      type: 'GIFT_WITH_PURCHASE',
      status: 'active',
      params: { giftProductId: gift, giftQty: 1 },
      startsAt: new Date(Date.now() - 3_600_000),
      endsAt: new Date(Date.now() + 86_400_000),
      allOutlets: false,
      createdBy: owner.id,
    });
    const ctx = await shop({ [product]: 6, [gift]: 6 });
    await db.execute(
      sql`insert into promotion_outlets (promotion_id, outlet_id) values (${promoId}, ${ctx.outlet.id})`,
    );
    const saleDoc = await sell(ctx.ba, ctx.outlet.id, [{ productId: product, qty: 1 }], 100_000);
    const giftLine = saleDoc.lines.find((l) => l.productId === gift);
    expect(giftLine).toBeDefined();
    const res = await call('POST', '/requests', {
      cookie: ctx.ba.cookie,
      body: {
        type: 'return',
        orderId: saleDoc.id,
        items: [{ orderLineId: giftLine?.id, qty: 1, condition: 'resalable' }],
      },
    });
    expect(res.body.code).toBe('VALIDATION_FAILED');

    await call('POST', '/sales/{id}/void', {
      cookie: ctx.ba.cookie,
      params: { id: saleDoc.id },
      body: { reason: 'Salah' },
    });
    const mainLine = saleDoc.lines.find((l) => l.productId === product);
    const afterVoid = await call('POST', '/requests', {
      cookie: ctx.ba.cookie,
      body: {
        type: 'return',
        orderId: saleDoc.id,
        items: [{ orderLineId: mainLine?.id, qty: 1, condition: 'resalable' }],
      },
    });
    expect(afterVoid.body.code).toBe('ALREADY_VOIDED');
    await db.update(promotions).set({ status: 'paused' }).where(eq(promotions.id, promoId));
  });
});

describe('supervisor direct entry', () => {
  it('posts a restock and an adjustment at once, with the reason on the ledger', async () => {
    const product = await createProduct(db);
    const { outlet, spv, ba } = await shop({ [product]: 2 });
    const restock = await call('POST', '/stock/direct', {
      cookie: spv.cookie,
      body: {
        kind: 'restock',
        outletId: outlet.id,
        reason: 'Kiriman gudang pusat',
        items: [{ productId: product, qty: 5 }],
      },
    });
    expect(restock.status, JSON.stringify(restock.body)).toBe(201);
    expect(restock.body).toMatchObject({ movements: 1, units: 5 });
    expect(await onHand(outlet.id, product)).toBe(7);

    const adjust = await call('POST', '/stock/direct', {
      cookie: spv.cookie,
      body: {
        kind: 'adjustment',
        outletId: outlet.id,
        reason: 'hilang',
        note: 'Hasil opname',
        items: [{ productId: product, countedQty: 4 }],
      },
    });
    expect(adjust.status).toBe(201);
    expect(await onHand(outlet.id, product)).toBe(4);
    const [movement] = await db
      .select()
      .from(stockMovements)
      .where(
        and(
          eq(stockMovements.productId, product),
          eq(stockMovements.type, 'adjustment'),
          eq(stockMovements.outletId, outlet.id),
        ),
      );
    expect(movement).toMatchObject({
      qtyDelta: -3,
      reason: 'hilang: Hasil opname',
      refType: 'direct_entry',
    });

    const audits = await db.select().from(auditLog).where(eq(auditLog.entityId, outlet.id));
    expect(audits.map((a) => a.action)).toEqual(
      expect.arrayContaining(['stock.direct_restock', 'stock.direct_adjustment']),
    );
    expect((await reconcile(db, { outletIds: [outlet.id] })).drift).toEqual([]);

    // a BA cannot, and an outlet that was never counted cannot take direct entry
    const denied = await call('POST', '/stock/direct', {
      cookie: ba.cookie,
      body: {
        kind: 'restock',
        outletId: outlet.id,
        reason: 'Coba saja',
        items: [{ productId: product, qty: 1 }],
      },
    });
    expect(denied.status).toBe(403);
    const fresh = await createOutlet(db);
    const uncounted = await call('POST', '/stock/direct', {
      cookie: spv.cookie,
      body: {
        kind: 'restock',
        outletId: fresh.id,
        reason: 'Kiriman',
        items: [{ productId: product, qty: 1 }],
      },
    });
    expect(uncounted.body.code).toBe('OUTLET_NOT_INITIALIZED');
  });

  it('refuses an adjustment that would need a missing reason or a negative count', async () => {
    const product = await createProduct(db);
    const { outlet, spv } = await shop();
    for (const body of [
      {
        kind: 'adjustment',
        outletId: outlet.id,
        reason: 'bebas',
        items: [{ productId: product, countedQty: 1 }],
      },
      {
        kind: 'adjustment',
        outletId: outlet.id,
        reason: 'rusak',
        items: [{ productId: product, countedQty: -1 }],
      },
      {
        kind: 'restock',
        outletId: outlet.id,
        reason: 'x',
        items: [{ productId: product, qty: 1 }],
      },
    ]) {
      expect((await call('POST', '/stock/direct', { cookie: spv.cookie, body })).body.code).toBe(
        'VALIDATION_FAILED',
      );
    }
  });
});

describe('notifications', () => {
  it('shows each user only their own, counts unread, and marks read', async () => {
    const product = await createProduct(db);
    const { spv, ba } = await shop();
    await call('POST', '/requests', {
      cookie: ba.cookie,
      body: { type: 'restock', items: [{ productId: product, qty: 1 }] },
    });
    const before = (await call('GET', '/notifications/unread-count', { cookie: spv.cookie })).body
      .count;
    expect(before).toBeGreaterThan(0);
    expect((await call('GET', '/notifications', { cookie: ba.cookie })).body.items).toHaveLength(0);

    const list = (
      await call('GET', '/notifications', { cookie: spv.cookie, query: { unread: 'true' } })
    ).body.items;
    const first = list[0];
    // another user's id is ignored, own id is marked
    const foreign = await call('POST', '/notifications/read', {
      cookie: ba.cookie,
      body: { ids: [first.id] },
    });
    expect(foreign.body.count).toBe(0);
    const mine = await call('POST', '/notifications/read', {
      cookie: spv.cookie,
      body: { ids: [first.id] },
    });
    expect(mine.body.count).toBe(before - 1);
    const all = await call('POST', '/notifications/read', {
      cookie: spv.cookie,
      body: { all: true },
    });
    expect(all.body.count).toBe(0);
    const stored = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, spv.user.id));
    expect(stored.every((n) => n.readAt !== null)).toBe(true);
  });
});
