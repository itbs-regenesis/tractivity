import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import ExcelJS from 'exceljs';
import { beforeAll, describe, expect, it } from 'vitest';
import { auditLog, promotions } from '../../src/server/db/schema';
import { csvCell } from '../../src/server/services/exports';
import {
  APP_URL,
  call,
  configureApi,
  findRoute,
  makeUser,
  signIn,
  type TestUser,
} from './api-helpers';
import { insertMovements, insertSale } from './fixtures';
import { createOutlet, createProduct, openConnections } from './helpers';

const { appDb: db } = openConnections();
beforeAll(configureApi);

type Signed = { user: TestUser; cookie: string };
async function signedIn(role: 'sales' | 'spv'): Promise<Signed> {
  const user = await makeUser(db, { role });
  return { user, cookie: await signIn(user) };
}

const NOON = (date: string) => `${date}T05:00:00Z`;

const percentPromo = (overrides: Record<string, unknown> = {}) => ({
  name: `Uji ${randomUUID().slice(0, 8)}`,
  description: null,
  type: 'PERCENT_OFF',
  status: 'active',
  params: { percent: '10' },
  startsAt: '2026-01-01T00:00:00.000Z',
  endsAt: '2099-01-01T00:00:00.000Z',
  daysOfWeek: null,
  allOutlets: true,
  outletIds: [],
  eligibleProductIds: [],
  priority: 50,
  stackingMode: 'EXCLUSIVE',
  maxTotalUses: null,
  ...overrides,
});

describe('promotion manager', () => {
  it('creates, edits and pauses a promotion, audited, for supervisors only', async () => {
    const spv = await signedIn('spv');
    const ba = await signedIn('sales');
    const product = await createProduct(db);
    const created = await call('POST', '/promotions', {
      cookie: spv.cookie,
      body: percentPromo({ eligibleProductIds: [product], priority: 77 }),
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const id = created.body.promotion.id as string;
    expect(created.body.promotion).toMatchObject({
      type: 'PERCENT_OFF',
      eligibleProductIds: [product],
    });

    const edited = await call('PUT', '/promotions/{id}', {
      cookie: spv.cookie,
      params: { id },
      body: percentPromo({
        name: 'Diganti',
        params: { percent: '15' },
        priority: 77,
        eligibleProductIds: [product],
      }),
    });
    expect(edited.status).toBe(200);
    expect(edited.body.promotion).toMatchObject({ name: 'Diganti', params: { percent: '15' } });

    const paused = await call('PATCH', '/promotions/{id}', {
      cookie: spv.cookie,
      params: { id },
      body: { status: 'paused' },
    });
    expect(paused.body.status).toBe('paused');

    const list = await call('GET', '/promotions', { cookie: spv.cookie });
    expect(list.body.items.some((p: { id: string }) => p.id === id)).toBe(true);
    const actions = (await db.select().from(auditLog).where(eq(auditLog.entityId, id))).map(
      (a) => a.action,
    );
    expect(actions).toEqual(
      expect.arrayContaining(['promotion.create', 'promotion.update', 'promotion.status']),
    );

    expect((await call('GET', '/promotions', { cookie: ba.cookie })).status).toBe(403);
    expect(
      (await call('POST', '/promotions', { cookie: ba.cookie, body: percentPromo() })).status,
    ).toBe(403);
  });

  it('refuses bad parameters, bad periods and unknown references with the field named', async () => {
    const spv = await signedIn('spv');
    const post = (overrides: Record<string, unknown>) =>
      call('POST', '/promotions', { cookie: spv.cookie, body: percentPromo(overrides) });

    const badPercent = await post({ params: { percent: '101,5' } });
    expect(badPercent.body.code).toBe('VALIDATION_FAILED');
    expect(JSON.stringify(badPercent.body.details.fields)).toContain('params.percent');
    expect((await post({ endsAt: '2025-01-01T00:00:00.000Z' })).body.code).toBe(
      'VALIDATION_FAILED',
    );
    expect((await post({ allOutlets: false, outletIds: [] })).body.code).toBe('VALIDATION_FAILED');
    expect((await post({ allOutlets: false, outletIds: [randomUUID()] })).body.code).toBe(
      'VALIDATION_FAILED',
    );
    expect((await post({ eligibleProductIds: [randomUUID()] })).body.code).toBe(
      'VALIDATION_FAILED',
    );
    const gift = await post({
      type: 'GIFT_WITH_PURCHASE',
      params: { giftProductId: randomUUID(), giftQty: 1 },
    });
    expect(gift.body.code).toBe('VALIDATION_FAILED');
  });

  it('warns about an ambiguous overlap, but still saves', async () => {
    const spv = await signedIn('spv');
    const product = await createProduct(db);
    const first = await call('POST', '/promotions', {
      cookie: spv.cookie,
      body: percentPromo({ eligibleProductIds: [product], priority: 31 }),
    });
    expect(first.body.warnings).toEqual([]);
    const second = await call('POST', '/promotions', {
      cookie: spv.cookie,
      body: percentPromo({
        eligibleProductIds: [product],
        priority: 31,
        params: { percent: '20' },
      }),
    });
    expect(second.status).toBe(201);
    expect(second.body.warnings).toEqual([
      {
        promotionId: first.body.promotion.id,
        name: first.body.promotion.name,
        reason: 'same_priority_exclusive',
      },
    ]);
    // a stackable promotion does not compete
    const stackable = await call('POST', '/promotions', {
      cookie: spv.cookie,
      body: percentPromo({
        eligibleProductIds: [product],
        priority: 31,
        stackingMode: 'STACKABLE',
      }),
    });
    expect(stackable.body.warnings).toEqual([]);
    await db
      .update(promotions)
      .set({ status: 'paused' })
      .where(eq(promotions.id, first.body.promotion.id));
    await db
      .update(promotions)
      .set({ status: 'paused' })
      .where(eq(promotions.id, second.body.promotion.id));
    await db
      .update(promotions)
      .set({ status: 'paused' })
      .where(eq(promotions.id, stackable.body.promotion.id));
  });

  it('simulates a cart with the real engine, with and without a draft promotion', async () => {
    const spv = await signedIn('spv');
    const outlet = await createOutlet(db);
    const product = await createProduct(db, 200_000);
    const body = (draft?: unknown) => ({
      outletId: outlet.id,
      at: '2026-06-01T05:00:00.000Z',
      lines: [{ productId: product, qty: 2 }],
      ...(draft ? { draft } : {}),
    });

    const plain = await call('POST', '/promotions/simulate', { cookie: spv.cookie, body: body() });
    expect(plain.status, JSON.stringify(plain.body)).toBe(200);
    expect(plain.body).toMatchObject({
      grossSubtotal: 400_000,
      discountTotal: 0,
      grandTotal: 400_000,
    });

    const withDraft = await call('POST', '/promotions/simulate', {
      cookie: spv.cookie,
      body: body(percentPromo({ name: 'Rancangan', eligibleProductIds: [product] })),
    });
    expect(withDraft.body).toMatchObject({ discountTotal: 40_000, grandTotal: 360_000 });
    expect(withDraft.body.explanations[0]).toContain('Rancangan');
    expect(withDraft.body.running.map((r: { name: string }) => r.name)).toContain('Rancangan');

    // nothing was saved
    const list = await call('GET', '/promotions', { cookie: spv.cookie });
    expect(list.body.items.some((p: { name: string }) => p.name === 'Rancangan')).toBe(false);
    // outside the draft's period it does nothing
    const early = await call('POST', '/promotions/simulate', {
      cookie: spv.cookie,
      body: {
        ...body(percentPromo({ eligibleProductIds: [product] })),
        at: '2025-06-01T05:00:00.000Z',
      },
    });
    expect(early.body.discountTotal).toBe(0);
  });
});

describe('settings and audit log', () => {
  it('changes settings with validation, and audits who changed what', async () => {
    const spv = await signedIn('spv');
    const before = await call('GET', '/settings', { cookie: spv.cookie });
    expect(before.status).toBe(200);
    expect(before.body.voidWindowMinutes).toBeGreaterThan(0);

    const bad = await call('PATCH', '/settings', {
      cookie: spv.cookie,
      body: { voidWindowMinutes: 0 },
    });
    expect(bad.body.code).toBe('VALIDATION_FAILED');
    const unknown = await call('PATCH', '/settings', {
      cookie: spv.cookie,
      body: { lowStockThreshold: -1 },
    });
    expect(unknown.body.code).toBe('VALIDATION_FAILED');

    const changed = await call('PATCH', '/settings', {
      cookie: spv.cookie,
      body: { voidWindowMinutes: 45, businessName: 'Uriage Uji' },
    });
    expect(changed.body).toMatchObject({ voidWindowMinutes: 45, businessName: 'Uriage Uji' });
    try {
      const entries = await call('GET', '/audit', {
        cookie: spv.cookie,
        query: { action: 'settings.update', limit: '5' },
      });
      const latest = entries.body.items[0];
      expect(latest.actorName).toBe(`Uji ${spv.user.username}`);
      expect(latest.before.voidWindowMinutes).toBe(before.body.voidWindowMinutes);
      expect(latest.after.voidWindowMinutes).toBe(45);
    } finally {
      await call('PATCH', '/settings', {
        cookie: spv.cookie,
        body: {
          voidWindowMinutes: before.body.voidWindowMinutes,
          businessName: before.body.businessName,
        },
      });
    }
    const ba = await signedIn('sales');
    expect((await call('GET', '/settings', { cookie: ba.cookie })).status).toBe(403);
    expect((await call('GET', '/audit', { cookie: ba.cookie })).status).toBe(403);
  });

  it('filters and pages the audit log, newest first', async () => {
    const spv = await signedIn('spv');
    for (let i = 0; i < 3; i += 1) {
      await call('PATCH', '/settings', { cookie: spv.cookie, body: { idleHoursThreshold: 4 + i } });
    }
    await call('PATCH', '/settings', { cookie: spv.cookie, body: { idleHoursThreshold: 4 } });

    const first = await call('GET', '/audit', {
      cookie: spv.cookie,
      query: { action: 'settings.update', limit: '2', actorId: spv.user.id },
    });
    expect(first.body.items).toHaveLength(2);
    expect(first.body.nextCursor).not.toBeNull();
    const times = first.body.items.map((r: { at: string }) => r.at);
    expect([...times].sort().reverse()).toEqual(times);
    const second = await call('GET', '/audit', {
      cookie: spv.cookie,
      query: {
        action: 'settings.update',
        limit: '2',
        actorId: spv.user.id,
        cursor: first.body.nextCursor,
      },
    });
    expect(second.body.items.length).toBeGreaterThan(0);
    expect(
      second.body.items.every(
        (r: { actorName: string; action: string }) => r.action === 'settings.update',
      ),
    ).toBe(true);
  });
});

describe('exports', () => {
  async function dataset() {
    const outlet = await createOutlet(db);
    const [p1, p2] = [await createProduct(db, 100_000), await createProduct(db, 50_000)];
    const ba = await makeUser(db);
    await insertSale(db, {
      outletId: outlet.id,
      userId: ba.id,
      at: NOON('2026-02-10'),
      productId: p1,
      qty: 2,
      unitPrice: 100_000,
      discount: 20_000,
    });
    await insertSale(db, {
      outletId: outlet.id,
      userId: ba.id,
      at: NOON('2026-02-11'),
      productId: p2,
      qty: 1,
      unitPrice: 50_000,
    });
    await insertMovements(db, {
      outletId: outlet.id,
      productId: p1,
      userId: ba.id,
      rows: [
        { at: NOON('2026-02-01'), type: 'opening', delta: 6 },
        { at: NOON('2026-02-10'), type: 'sale', delta: -2 },
      ],
    });
    return { outlet, ba };
  }

  it('downloads sales as CSV with a BOM, one row per line, and audits it', async () => {
    const spv = await signedIn('spv');
    const { outlet } = await dataset();
    const res = await call('GET', '/exports/{kind}', {
      cookie: spv.cookie,
      params: { kind: 'sales' },
      query: { format: 'csv', from: '2026-02-01', to: '2026-02-28', outletId: outlet.id },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/csv');
    expect(res.headers.get('content-disposition')).toContain(
      'attachment; filename="penjualan-2026-02-01-2026-02-28.csv"',
    );
    const text = res.body as string;
    expect(text.startsWith('Nota,Tanggal,Waktu')).toBe(true);
    const lines = text.trim().split('\r\n');
    expect(lines).toHaveLength(1 + 2);
    expect(lines[1]).toContain(',2026-02-10,');
    expect(lines[1]).toContain(',2,100000,200000,20000,0,180000,tidak,');

    const entries = await call('GET', '/audit', {
      cookie: spv.cookie,
      query: { action: 'export.download', actorId: spv.user.id },
    });
    expect(entries.body.items[0]).toMatchObject({
      entityId: 'sales',
      after: { format: 'csv', outletId: outlet.id },
    });
  });

  it('downloads the ledger and the target attainment', async () => {
    const spv = await signedIn('spv');
    const { outlet } = await dataset();
    const ledger = await call('GET', '/exports/{kind}', {
      cookie: spv.cookie,
      params: { kind: 'ledger' },
      query: { from: '2026-02-01', to: '2026-02-28', outletId: outlet.id },
    });
    expect((ledger.body as string).trim().split('\r\n')).toHaveLength(1 + 2);
    const targets = await call('GET', '/exports/{kind}', {
      cookie: spv.cookie,
      params: { kind: 'targets' },
      query: { month: '2026-02' },
    });
    expect((targets.body as string).startsWith('Nama pengguna,Nama,Bulan')).toBe(true);
    const promos = await call('GET', '/exports/{kind}', {
      cookie: spv.cookie,
      params: { kind: 'promotions' },
    });
    expect(promos.status).toBe(200);
  });

  it('streams a file larger than one batch without losing or repeating a row', async () => {
    const spv = await signedIn('spv');
    const outlet = await createOutlet(db);
    const product = await createProduct(db, 10_000);
    const ba = await makeUser(db);
    // 4.500 sales with one line each: three batches of 2.000
    await db.execute(sql`
      with orders as (
        insert into sales_orders (id, receipt_no, client_uuid, outlet_id, created_by, occurred_at,
                                  business_date, status, gross_subtotal, discount_total, grand_total)
        select gen_random_uuid(), 'BULK-' || ${outlet.code} || '-' || g, gen_random_uuid(),
               ${outlet.id}::uuid, ${ba.id}::uuid, timestamptz '2026-04-10 05:00:00+00',
               date '2026-04-10', 'completed', 10000, 0, 10000
        from generate_series(1, 4500) g returning id)
      insert into sales_order_lines (id, order_id, product_id, sku_code_snapshot, product_name_snapshot,
                                     qty, unit_price, line_subtotal, line_total)
      select gen_random_uuid(), id, ${product}::uuid, 'BULK', 'Massal', 1, 10000, 10000, 10000 from orders`);

    const res = await call('GET', '/exports/{kind}', {
      cookie: spv.cookie,
      params: { kind: 'sales' },
      query: { from: '2026-04-10', to: '2026-04-10', outletId: outlet.id },
    });
    const rows = (res.body as string).trim().split('\r\n');
    expect(rows).toHaveLength(1 + 4_500);
    expect(new Set(rows.slice(1).map((r) => r.split(',')[0])).size).toBe(4_500);
  });

  it('starts a CSV with the byte order mark Excel needs to read accents', async () => {
    const spv = await signedIn('spv');
    const { handler } = findRoute('GET', '/exports/{kind}');
    const response = await handler(
      new Request(`${APP_URL}/api/v1/exports/promotions?format=csv`, {
        headers: {
          cookie: spv.cookie,
          'x-forwarded-for': '10.9.9.8',
          origin: APP_URL,
          host: 'app.test',
        },
      }),
      { params: Promise.resolve({ kind: 'promotions' }) },
    );
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  });

  it('writes a real XLSX workbook that can be read back', async () => {
    const spv = await signedIn('spv');
    const { outlet } = await dataset();
    const { handler } = findRoute('GET', '/exports/{kind}');
    const response = await handler(
      new Request(
        `${APP_URL}/api/v1/exports/sales?format=xlsx&from=2026-02-01&to=2026-02-28&outletId=${outlet.id}`,
        {
          headers: {
            cookie: spv.cookie,
            'x-forwarded-for': '10.9.9.9',
            origin: APP_URL,
            host: 'app.test',
          },
        },
      ),
      { params: Promise.resolve({ kind: 'sales' }) },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('spreadsheetml');
    const buffer = Buffer.from(await response.arrayBuffer());
    expect(buffer.subarray(0, 2).toString()).toBe('PK');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = workbook.worksheets[0];
    expect(sheet?.rowCount).toBe(1 + 2);
    expect(sheet?.getRow(1).getCell(1).value).toBe('Nota');
    expect(sheet?.getRow(2).getCell(15).value).toBe(180_000);
  });

  it('rejects other roles, bad kinds and a reversed period, and rate limits downloads', async () => {
    const ba = await signedIn('sales');
    const spv = await signedIn('spv');
    expect(
      (await call('GET', '/exports/{kind}', { cookie: ba.cookie, params: { kind: 'sales' } }))
        .status,
    ).toBe(403);
    expect(
      (await call('GET', '/exports/{kind}', { cookie: spv.cookie, params: { kind: 'nope' } }))
        .status,
    ).toBe(404);
    const reversed = await call('GET', '/exports/{kind}', {
      cookie: spv.cookie,
      params: { kind: 'sales' },
      query: { from: '2026-03-10', to: '2026-03-01' },
    });
    expect(reversed.body.code).toBe('VALIDATION_FAILED');
    const results = [];
    for (let i = 0; i < 12; i += 1) {
      results.push(
        await call('GET', '/exports/{kind}', {
          cookie: spv.cookie,
          params: { kind: 'promotions' },
        }),
      );
    }
    expect(results.some((r) => r.status === 429)).toBe(true);
  });
});

describe('csv safety', () => {
  it('quotes separators and quotes, and defuses formulas', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=SUM(A1:A9)')).toBe("'=SUM(A1:A9)");
    expect(csvCell('-1+1')).toBe("'-1+1");
    expect(csvCell(12_000)).toBe('12000');
    expect(csvCell(-5)).toBe('-5');
    expect(csvCell(null)).toBe('');
  });
});
