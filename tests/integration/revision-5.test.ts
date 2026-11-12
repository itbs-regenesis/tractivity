import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, businessDateOf } from '../../src/domain/dates';
import { classificationTable } from '../../src/server/services/exports-rev4';
import { saveTraffic, trafficRevisions } from '../../src/server/services/field';
import { createMovement, getVisitPlan, scorecardTrend } from '../../src/server/services/ops';
import { getStoreStockDetail } from '../../src/server/services/store-stock';
import { call, configureApi, makeUser, sessionCookie } from './api-helpers';
import {
  actorOf,
  context,
  createBa,
  createOutlet,
  createProducts,
  createRegion,
  open,
  rawShift,
} from './fixtures';
import { expectDbError, openConnections } from './helpers';

const { appDb: db, appSql } = openConnections();
beforeAll(configureApi);

async function world() {
  const region = await createRegion(db);
  const outletA = await createOutlet(db, region.id);
  const outletB = await createOutlet(db, region.id);
  const ba = await createBa(db, region.id);
  const spv = await makeUser(db, { role: 'SPV' });
  const manager = await makeUser(db, { role: 'MANAGER' });
  const productIds = await createProducts(db, 2);
  return { region, outletA, outletB, ba, spv, manager, productIds };
}

describe('deliveries and transfers of stock', () => {
  it('change the live estimate after the last count, idempotently, and never in place', async () => {
    const w = await world();
    const [p1, p2] = w.productIds as [string, string];
    const day = addDays(businessDateOf(new Date()), -1);
    await rawShift(db, {
      baId: w.ba.id,
      outletId: w.outletA.id,
      date: day,
      opening: [
        [p1, 0],
        [p2, 3],
      ],
      closing: [
        [p1, 0],
        [p2, 3],
      ],
    });
    const other = await createBa(db, w.region.id);
    await rawShift(db, {
      baId: other.id,
      outletId: w.outletB.id,
      date: day,
      opening: [
        [p1, 30],
        [p2, 30],
      ],
      closing: [
        [p1, 30],
        [p2, 30],
      ],
    });

    const input = {
      clientUuid: crypto.randomUUID(),
      kind: 'DELIVERY' as const,
      toOutletId: w.outletA.id,
      items: [{ productId: p1, qty: 12 }],
    };
    const first = await createMovement(db, context(w.spv.id), actorOf(w.spv), input, new Date());
    expect(first.items).toHaveLength(1);
    const again = await createMovement(db, context(w.spv.id), actorOf(w.spv), input, new Date());
    expect(again.items[0]?.id).toBe(first.items[0]?.id);

    await createMovement(
      db,
      context(w.spv.id),
      actorOf(w.spv),
      {
        clientUuid: crypto.randomUUID(),
        kind: 'TRANSFER',
        fromOutletId: w.outletB.id,
        toOutletId: w.outletA.id,
        items: [{ productId: p2, qty: 5 }],
      },
      new Date(),
    );
    const a = await getStoreStockDetail(db, new Date(), w.outletA.id);
    expect(a.lines.find((l) => l.productId === p1)).toMatchObject({ qty: 12, movedSince: 12 });
    expect(a.lines.find((l) => l.productId === p2)).toMatchObject({ qty: 8, movedSince: 5 });
    const b = await getStoreStockDetail(db, new Date(), w.outletB.id);
    expect(b.lines.find((l) => l.productId === p2)).toMatchObject({ qty: 25, movedSince: -5 });

    await expectDbError(() => appSql`update stock_movements set qty = 1`);
    await expectDbError(() => appSql`delete from stock_movements`);
  });

  it('refuse a transfer to the same store, a delivery with a source, an unknown store, and a BA', async () => {
    const w = await world();
    const cookie = await sessionCookie(db, w.spv);
    const [p1] = w.productIds as [string];
    const base = { clientUuid: crypto.randomUUID(), items: [{ productId: p1, qty: 1 }] };
    const same = await call('POST', '/stock-movements', {
      cookie,
      body: { ...base, kind: 'TRANSFER', fromOutletId: w.outletA.id, toOutletId: w.outletA.id },
    });
    expect(same.status).toBe(400);
    const sourced = await call('POST', '/stock-movements', {
      cookie,
      body: { ...base, kind: 'DELIVERY', fromOutletId: w.outletB.id, toOutletId: w.outletA.id },
    });
    expect(sourced.status).toBe(400);
    const unknown = await call('POST', '/stock-movements', {
      cookie,
      body: { ...base, kind: 'DELIVERY', toOutletId: crypto.randomUUID() },
    });
    expect(unknown.status).toBe(404);
    const denied = await call('POST', '/stock-movements', {
      cookie: await sessionCookie(db, w.ba),
      body: { ...base, kind: 'DELIVERY', toOutletId: w.outletA.id },
    });
    expect(denied.status).toBe(403);
    const ok = await call('POST', '/stock-movements', {
      cookie,
      body: { ...base, kind: 'DELIVERY', toOutletId: w.outletA.id },
    });
    expect(ok.status).toBe(201);
    const list = await call('GET', '/stock-movements', {
      cookie,
      query: { outletId: w.outletA.id },
    });
    expect(list.body.items.length).toBeGreaterThan(0);
  });
});

describe('the visit plan', () => {
  it('flags out of stock, no shelf count and no scorecard, and puts the neediest first', async () => {
    const w = await world();
    const [p1] = w.productIds as [string];
    const day = addDays(businessDateOf(new Date()), -1);
    await rawShift(db, {
      baId: w.ba.id,
      outletId: w.outletA.id,
      date: day,
      opening: [[p1, 0]],
      closing: [[p1, 0]],
    });
    const plan = await getVisitPlan(db, new Date(), { regionId: w.region.id });
    const a = plan.stores.find((s) => s.outletId === w.outletA.id);
    expect(a?.alerts).toEqual(
      expect.arrayContaining(['OUT_OF_STOCK', 'NO_STOCK_VISIT', 'NO_SCORECARD']),
    );
    const b = plan.stores.find((s) => s.outletId === w.outletB.id);
    expect(b?.alerts).not.toContain('OUT_OF_STOCK');
    expect(plan.stores[0]?.outletId).toBe(w.outletA.id);
    const api = await call('GET', '/visit-plan', { cookie: await sessionCookie(db, w.spv) });
    expect(api.status).toBe(200);
    expect(
      (await call('GET', '/visit-plan', { cookie: await sessionCookie(db, w.ba) })).status,
    ).toBe(403);
  });

  it('answers the scorecard trend for staff only', async () => {
    const w = await world();
    const trend = await scorecardTrend(db, new Date(), { regionId: w.region.id, months: 6 });
    expect(trend.points).toEqual([]);
    const ok = await call('GET', '/scorecards/trend', {
      cookie: await sessionCookie(db, w.spv),
      query: { months: '3' },
    });
    expect(ok.status).toBe(200);
    expect(
      (await call('GET', '/scorecards/trend', { cookie: await sessionCookie(db, w.ba) })).status,
    ).toBe(403);
  });
});

describe('competitor tags', () => {
  it('are kept in every version, and an unknown tag is refused', async () => {
    const w = await world();
    await open(db, w.ba, w.outletA.id);
    await saveTraffic(
      db,
      context(w.ba.id),
      actorOf(w.ba),
      {
        clientUuid: crypto.randomUUID(),
        visitors: 10,
        approached: 3,
        browsing: 2,
        competitorTags: ['LRP:PROMO', 'ERHA:GWP', 'LRP:PROMO'],
      },
      new Date(),
    );
    const cookie = await sessionCookie(db, w.ba);
    const today = await call('GET', '/traffic/today', { cookie });
    expect(today.body.current.competitorTags).toEqual(['LRP:PROMO', 'ERHA:GWP']);
    const [row] = (await trafficRevisions(db, today.body.shift.id)).items;
    expect(row?.competitorTags).toHaveLength(2);

    const bad = await call('POST', '/traffic', {
      cookie,
      body: {
        clientUuid: crypto.randomUUID(),
        visitors: 1,
        approached: 0,
        browsing: 0,
        competitorTags: ["LRP:'; drop table users; --"],
      },
    });
    expect(bad.status).toBe(400);
  });
});

describe('the new exports and the backup download', () => {
  it('give the Manager the four new datasets, and the Superadmin only the backup', async () => {
    const w = await world();
    const cookie = await sessionCookie(db, w.manager);
    const range = {
      from: addDays(businessDateOf(new Date()), -30),
      to: businessDateOf(new Date()),
    };
    for (const kind of ['scorecard', 'pemindahan-stok', 'stok-realtime', 'klasifikasi']) {
      const res = await call('GET', '/exports/{kind}', {
        cookie,
        params: { kind },
        query: { ...range, format: 'csv' },
      });
      expect(res.status, kind).toBe(200);
    }
    expect((await classificationTable(db, new Date())).headers).toContain('Kelas');

    const sup = await makeUser(db, { role: 'SUPERADMIN' });
    for (const name of ['../../etc/passwd', 'x.txt', '..%2Fsecret.dump', 'a/b.dump']) {
      const res = await call('GET', '/system/backups/{name}', {
        cookie: await sessionCookie(db, sup),
        params: { name },
      });
      expect([400, 404]).toContain(res.status);
    }
    const missing = await call('GET', '/system/backups/{name}', {
      cookie: await sessionCookie(db, sup),
      params: { name: 'nope.dump' },
    });
    expect(missing.status).toBe(404);
    const denied = await call('GET', '/system/backups/{name}', {
      cookie,
      params: { name: 'nope.dump' },
    });
    expect(denied.status).toBe(403);
  });
});
