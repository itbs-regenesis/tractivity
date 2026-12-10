import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { AppError } from '../../src/domain/errors';
import { auditLog, saleCustomers, trafficReports } from '../../src/server/db/schema';
import { correctSale, createSale, listSales } from '../../src/server/services/sales';
import { updateSettings } from '../../src/server/services/settings';
import { call, configureApi, makeUser, sessionCookie } from './api-helpers';
import {
  activeProductIds,
  actorOf,
  context,
  createBa,
  createOutlet,
  createProducts,
  createRegion,
  open,
  pinToMidday,
} from './fixtures';
import { expectDbError, openConnections } from './helpers';

const { appDb: db, appSql, migratorSql } = openConnections();
beforeAll(configureApi);

const code = async (run: () => Promise<unknown>): Promise<string> => {
  try {
    await run();
  } catch (error) {
    if (error instanceof AppError) return error.code;
    throw error;
  }
  return 'OK';
};

async function world() {
  const region = await createRegion(db);
  const outlet = await createOutlet(db, region.id);
  const ba = await createBa(db, region.id);
  const manager = await makeUser(db, { role: 'MANAGER' });
  const spv = await makeUser(db, { role: 'SPV' });
  await createProducts(db, 4);
  const ids = await activeProductIds(db);
  return { region, outlet, ba, manager, spv, ids };
}
type World = Awaited<ReturnType<typeof world>>;

const sell = (w: World, customer?: unknown, now = new Date()) =>
  createSale(
    db,
    context(w.ba.id),
    actorOf(w.ba),
    {
      clientUuid: crypto.randomUUID(),
      customer: customer as never,
      items: [{ productId: w.ids[0] as string, qty: 2 }],
    },
    now,
  );

describe('the customer of a sale', () => {
  it('records the name and a normalized phone number, and the Manager reads both', async () => {
    const w = await world();
    await open(db, w.ba, w.outlet.id);
    const created = await sell(w, { name: '  Ibu  Sari ', phone: '0812-3456-7890' });
    expect(created.customer).toMatchObject({ status: 'RECORDED', name: 'Ibu Sari' });

    const cookie = await sessionCookie(db, w.manager);
    const got = await call('GET', '/sales/{id}', { cookie, params: { id: created.id } });
    expect(got.body.customer).toEqual({
      status: 'RECORDED',
      name: 'Ibu Sari',
      phone: '+6281234567890',
    });
  });

  it('the DA sees the name and a masked number, the SPV only that there is one', async () => {
    const w = await world();
    await open(db, w.ba, w.outlet.id);
    const created = await sell(w, { name: 'Pak Budi', phone: '081298765432' });

    const forBa = await call('GET', '/sales/{id}', {
      cookie: await sessionCookie(db, w.ba),
      params: { id: created.id },
    });
    expect(forBa.body.customer.name).toBe('Pak Budi');
    expect(forBa.body.customer.phone).toMatch(/^\+62•+5432$/);

    const forSpv = await call('GET', '/sales/{id}', {
      cookie: await sessionCookie(db, w.spv),
      params: { id: created.id },
    });
    expect(forSpv.body.customer).toEqual({ status: 'RECORDED', name: null, phone: null });
  });

  it('a customer who declined is recorded as declined, with no name or number', async () => {
    const w = await world();
    await open(db, w.ba, w.outlet.id);
    const created = await sell(w, { declined: true });
    expect(created.customer).toEqual({ status: 'DECLINED', name: null, phone: null });
    const [row] = await db.select().from(saleCustomers).where(eq(saleCustomers.saleId, created.id));
    expect(row).toMatchObject({ declined: true, name: null, phone: null });
  });

  it('a sale without any customer entry (an old queued request) says NONE', async () => {
    const w = await world();
    await open(db, w.ba, w.outlet.id);
    expect((await sell(w)).customer.status).toBe('NONE');
  });

  it('refuses a bad phone number or name and records nothing', async () => {
    const w = await world();
    await open(db, w.ba, w.outlet.id);
    const cookie = await sessionCookie(db, w.ba);
    const body = (customer: unknown) => ({
      clientUuid: crypto.randomUUID(),
      customer,
      items: [{ productId: w.ids[0], qty: 1 }],
    });
    const badPhone = await call('POST', '/sales', {
      cookie,
      body: body({ name: 'Ibu Sari', phone: '12345' }),
    });
    expect(badPhone.status).toBe(400);
    expect(JSON.stringify(badPhone.body.details)).toContain('customer.phone');
    const shortName = await call('POST', '/sales', {
      cookie,
      body: body({ name: 'I', phone: '081234567890' }),
    });
    expect(shortName.status).toBe(400);
    // declined together with a name is a contradiction, not a skip
    const both = await call('POST', '/sales', {
      cookie,
      body: body({ declined: true, name: 'Ibu Sari', phone: '081234567890' }),
    });
    expect(both.status).toBe(400);
    const listed = await listSales(db, {
      actor: actorOf(w.ba),
      voided: 'include',
      limit: 10,
    });
    expect(listed.items).toHaveLength(0);
  });

  it('the phone number never reaches the audit log', async () => {
    const w = await world();
    await open(db, w.ba, w.outlet.id);
    const created = await sell(w, { name: 'Ibu Sari', phone: '081234567890' });
    const rows = await db.select().from(auditLog).where(eq(auditLog.entityId, created.id));
    expect(rows.length).toBeGreaterThan(0);
    const text = JSON.stringify(rows);
    expect(text).not.toContain('81234567890');
    expect(text).not.toContain('Ibu Sari');
    expect(rows.find((r) => r.action === 'sale.created')?.after).toMatchObject({
      customer: 'recorded',
    });
  });

  it('a Manager correction keeps the customer on the replacement sale', async () => {
    const w = await world();
    await open(db, w.ba, w.outlet.id);
    const created = await sell(w, { name: 'Ibu Sari', phone: '081234567890' });
    const fixed = await correctSale(
      db,
      context(w.manager.id),
      actorOf(w.manager),
      created.id,
      { items: [{ productId: w.ids[1] as string, qty: 1 }], reason: 'Salah produk' },
      new Date(),
    );
    expect(fixed.correctedFrom).toBe(created.id);
    expect(fixed.customer).toMatchObject({
      status: 'RECORDED',
      name: 'Ibu Sari',
      phone: '+6281234567890',
    });
  });

  it('the customer table is append only for the app and for the owner', async () => {
    const w = await world();
    await open(db, w.ba, w.outlet.id);
    const created = await sell(w, { name: 'Ibu Sari', phone: '081234567890' });
    const update = await expectDbError(
      () => appSql`update sale_customers set name = 'x' where sale_id = ${created.id}`,
    );
    expect(update.code).toBe('42501');
    const del = await expectDbError(
      () => appSql`delete from sale_customers where sale_id = ${created.id}`,
    );
    expect(del.code).toBe('42501');
    const owner = await expectDbError(
      () => migratorSql`update sale_customers set name = 'x' where sale_id = ${created.id}`,
    );
    expect(owner.message).toContain('APPEND_ONLY');
  });
});

describe('Data Traffic', () => {
  const figures = { visitors: 40, approached: 25, browsing: 10 };
  async function post(w: World, body: Record<string, unknown>) {
    return call('POST', '/traffic', {
      cookie: await sessionCookie(db, w.ba),
      body: { clientUuid: crypto.randomUUID(), ...figures, ...body },
    });
  }

  it('needs an open work day', async () => {
    const w = await world();
    const res = await post(w, {});
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('SHIFT_NOT_OPEN');
  });

  it('every save is a new revision; the newest is current and the older ones stay as the trail', async () => {
    const w = await world();
    await open(db, w.ba, w.outlet.id);
    const first = await post(w, {});
    expect(first.status).toBe(201);
    expect(first.body.current).toMatchObject({ revision: 1, visitors: 40 });
    const second = await post(w, { visitors: 55, approached: 30, storeUriageTransactions: 7 });
    expect(second.body.current).toMatchObject({
      revision: 2,
      visitors: 55,
      storeUriageTransactions: 7,
    });

    const manager = await sessionCookie(db, w.manager);
    const list = await call('GET', '/traffic', {
      cookie: manager,
      query: { from: '2020-01-01', to: '2099-12-31', outletId: w.outlet.id },
    });
    expect(list.status).toBe(200);
    expect(list.body.days).toHaveLength(1);
    const day = list.body.days[0];
    expect(day).toMatchObject({ revisions: 2, baName: expect.any(String) });
    expect(day.current.visitors).toBe(55);
    expect(day.trail).toMatchObject({ late: false, recordedByName: expect.any(String) });
    expect(new Date(day.trail.recordedAt).getTime()).toBeGreaterThanOrEqual(
      new Date(day.trail.capturedAt).getTime() - 1,
    );

    const trail = await call('GET', '/traffic/{id}/revisions', {
      cookie: manager,
      params: { id: day.shiftId },
    });
    expect(trail.body.items.map((r: { revision: number }) => r.revision)).toEqual([2, 1]);
    expect(trail.body.items[1].visitors).toBe(40);
  });

  it('sending the same request twice saves one revision', async () => {
    const w = await world();
    await open(db, w.ba, w.outlet.id);
    const cookie = await sessionCookie(db, w.ba);
    const body = { clientUuid: crypto.randomUUID(), ...figures };
    expect((await call('POST', '/traffic', { cookie, body })).status).toBe(201);
    expect((await call('POST', '/traffic', { cookie, body })).status).toBe(201);
    const rows = await db.select().from(trafficReports).where(eq(trafficReports.baId, w.ba.id));
    expect(rows).toHaveLength(1);
  });

  it('refuses numbers that do not add up', async () => {
    const w = await world();
    await open(db, w.ba, w.outlet.id);
    const res = await post(w, { visitors: 10, approached: 12 });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body.details)).toContain('more_than_visitors');
  });

  it('the Uriage purchases beside the figures are counted from the sales log, not typed', async () => {
    const w = await world();
    await open(db, w.ba, w.outlet.id);
    await sell(w, { declined: true });
    await sell(w, { declined: true });
    await post(w, {});
    const res = await call('GET', '/traffic/today', { cookie: await sessionCookie(db, w.ba) });
    expect(res.body).toMatchObject({ uriageTransactions: 2, uriageUnits: 4 });

    const list = await call('GET', '/traffic', {
      cookie: await sessionCookie(db, w.manager),
      query: { from: '2020-01-01', to: '2099-12-31', outletId: w.outlet.id },
    });
    expect(list.body.funnel).toMatchObject({
      visitors: 40,
      approached: 25,
      browsing: 10,
      bought: 2,
      approachRate: 62.5,
      browsingRate: 25,
      buyingRate: 5,
      daysReported: 1,
      daysMissing: 0,
    });
  });

  it('a work day without numbers shows up as missing, not as zero visitors', async () => {
    const w = await world();
    await open(db, w.ba, w.outlet.id);
    const list = await call('GET', '/traffic', {
      cookie: await sessionCookie(db, w.manager),
      query: { from: '2020-01-01', to: '2099-12-31', outletId: w.outlet.id },
    });
    expect(list.body.days[0].current).toBeNull();
    expect(list.body.funnel).toMatchObject({ visitors: 0, daysReported: 0, daysMissing: 1 });
  });

  it('an offline save keeps the time it was seen and is marked late', async () => {
    pinToMidday();
    const w = await world();
    await open(db, w.ba, w.outlet.id);
    const seen = new Date(Date.now() - 3 * 60 * 60 * 1000); // three hours ago, same shift
    const res = await post(w, { clientTime: seen.toISOString() });
    expect(res.status).toBe(201);
    expect(res.body.trail.late).toBe(true);
    expect(Math.abs(new Date(res.body.trail.capturedAt).getTime() - seen.getTime())).toBeLessThan(
      1000,
    );
    expect(new Date(res.body.trail.recordedAt).getTime()).toBeGreaterThan(seen.getTime());
  });

  it('only the DA can save, and the DA cannot read the staff list', async () => {
    const w = await world();
    await open(db, w.ba, w.outlet.id);
    for (const user of [w.manager, w.spv]) {
      const res = await call('POST', '/traffic', {
        cookie: await sessionCookie(db, user),
        body: { clientUuid: crypto.randomUUID(), ...figures },
      });
      expect(res.status).toBe(403);
    }
    const asBa = await call('GET', '/traffic', {
      cookie: await sessionCookie(db, w.ba),
      query: { from: '2020-01-01', to: '2099-12-31' },
    });
    expect(asBa.status).toBe(403);
  });

  it('the saved rows cannot be changed or deleted', async () => {
    const w = await world();
    await open(db, w.ba, w.outlet.id);
    await post(w, {});
    const update = await expectDbError(
      () => appSql`update traffic_reports set visitors = 1 where ba_id = ${w.ba.id}`,
    );
    expect(update.code).toBe('42501');
    const del = await expectDbError(
      () => appSql`delete from traffic_reports where ba_id = ${w.ba.id}`,
    );
    expect(del.code).toBe('42501');
  });
});

describe('stock visits by the supervisor', () => {
  const visit = (w: World, who: { id: string }, body = {}) =>
    sessionCookie(db, who).then((cookie) =>
      call('POST', '/stock-visits', {
        cookie,
        body: {
          clientUuid: crypto.randomUUID(),
          outletId: w.outlet.id,
          items: [
            { productId: w.ids[0], qty: 1 },
            { productId: w.ids[1], qty: 9 },
          ],
          ...body,
        },
      }),
    );

  it('the supervisor counts a shop; products at or below the low level are marked', async () => {
    const w = await world();
    const res = await visit(w, w.spv);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      outletId: w.outlet.id,
      itemCount: 2,
      lowCount: 1,
      lowLevel: 3,
      restockAdvised: false,
      late: false,
    });
    expect(res.body.visitedByName).toBeTruthy();
    expect(new Date(res.body.recordedAt).getTime()).toBeGreaterThanOrEqual(
      new Date(res.body.capturedAt).getTime() - 1,
    );

    const detail = await call('GET', '/stock-visits/{id}', {
      cookie: await sessionCookie(db, w.manager),
      params: { id: res.body.id },
    });
    expect(detail.body.items.map((i: { qty: number; low: boolean }) => [i.qty, i.low])).toEqual([
      [1, true],
      [9, false],
    ]);
  });

  it('sending the same visit twice records one', async () => {
    const w = await world();
    const clientUuid = crypto.randomUUID();
    const first = await visit(w, w.spv, { clientUuid });
    const again = await visit(w, w.spv, { clientUuid });
    expect(again.body.id).toBe(first.body.id);
  });

  it('refuses a duplicate product, an inactive shop and an unknown product', async () => {
    const w = await world();
    const dup = await visit(w, w.spv, {
      items: [
        { productId: w.ids[0], qty: 1 },
        { productId: w.ids[0], qty: 2 },
      ],
    });
    expect(dup.status).toBe(400);
    const closed = await createOutlet(db, w.region.id, { isActive: false });
    expect((await visit(w, w.spv, { outletId: closed.id })).status).toBe(400);
    const unknown = await visit(w, w.spv, {
      items: [{ productId: crypto.randomUUID(), qty: 1 }],
    });
    expect([400, 409]).toContain(unknown.status);
  });

  it('the Manager can count too, a DA cannot', async () => {
    const w = await world();
    expect((await visit(w, w.manager)).status).toBe(201);
    const asBa = await call('POST', '/stock-visits', {
      cookie: await sessionCookie(db, w.ba),
      body: {
        clientUuid: crypto.randomUUID(),
        outletId: w.outlet.id,
        items: [{ productId: w.ids[0], qty: 1 }],
      },
    });
    expect(asBa.status).toBe(403);
  });

  it('the watch list says restock, low, never checked and fine, with the urgent shops first', async () => {
    const w = await world();
    const quiet = await createOutlet(db, w.region.id);
    const advised = await createOutlet(db, w.region.id);
    const never = await createOutlet(db, w.region.id);
    await visit(w, w.spv, { items: [{ productId: w.ids[0], qty: 20 }] }); // fine
    await visit(w, w.spv, {
      outletId: advised.id,
      restockAdvised: true,
      note: 'Rak hampir kosong',
    });
    await visit(w, w.spv, { outletId: quiet.id }); // one product low
    const res = await call('GET', '/stock-visits/watch', {
      cookie: await sessionCookie(db, w.manager),
      query: { regionId: w.region.id },
    });
    expect(res.status).toBe(200);
    const status = (id: string) =>
      res.body.rows.find((r: { outletId: string }) => r.outletId === id)?.status;
    expect(status(advised.id)).toBe('RESTOCK');
    expect(status(quiet.id)).toBe('LOW');
    expect(status(w.outlet.id)).toBe('OK');
    expect(status(never.id)).toBe('NONE');
    const order = res.body.rows.map((r: { status: string }) => r.status);
    expect(order.indexOf('RESTOCK')).toBeLessThan(order.indexOf('LOW'));
    expect(order.indexOf('LOW')).toBeLessThan(order.indexOf('OK'));
    const low = res.body.rows.find((r: { outletId: string }) => r.outletId === quiet.id);
    expect(low.lowItems).toEqual([{ productName: expect.any(String), qty: 1 }]);
  });

  it('the low level is a setting, and an old visit keeps the level it was recorded with', async () => {
    const w = await world();
    const before = await visit(w, w.spv);
    expect(before.body.lowLevel).toBe(3);
    await updateSettings(db, context(w.manager.id), { low_stock_units: 10 }, 'MANAGER');
    try {
      const after = await visit(w, w.spv);
      expect(after.body).toMatchObject({ lowLevel: 10, lowCount: 2 });
      const old = await call('GET', '/stock-visits/{id}', {
        cookie: await sessionCookie(db, w.manager),
        params: { id: before.body.id },
      });
      expect(old.body).toMatchObject({ lowLevel: 3, lowCount: 1 });
    } finally {
      await updateSettings(db, context(w.manager.id), { low_stock_units: 3 }, 'MANAGER');
    }
  });

  it('the last visit of a shop is the starting point of the next one', async () => {
    const w = await world();
    expect(
      (
        await call('GET', '/stock-visits/last', {
          cookie: await sessionCookie(db, w.spv),
          query: { outletId: w.outlet.id },
        })
      ).body,
    ).toEqual({ visit: null, counts: [] });
    await visit(w, w.spv);
    const last = await call('GET', '/stock-visits/last', {
      cookie: await sessionCookie(db, w.spv),
      query: { outletId: w.outlet.id },
    });
    expect(last.body.counts).toHaveLength(2);
  });

  it('visits are append only and audited', async () => {
    const w = await world();
    const res = await visit(w, w.spv);
    const update = await expectDbError(
      () => appSql`update stock_visits set restock_advised = true where id = ${res.body.id}`,
    );
    expect(update.code).toBe('42501');
    const items = await expectDbError(
      () => appSql`delete from stock_visit_items where visit_id = ${res.body.id}`,
    );
    expect(items.code).toBe('42501');
    const rows = await db.select().from(auditLog).where(eq(auditLog.entityId, res.body.id));
    expect(rows.map((r) => r.action)).toEqual(['stock_visit.created']);
  });
});

describe('a missing work day is told apart from a code error', () => {
  it('the helper agrees', async () => {
    const w = await world();
    expect(await code(() => sell(w))).toBe('SHIFT_NOT_OPEN');
  });
});
