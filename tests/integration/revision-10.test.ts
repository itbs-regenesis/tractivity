import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, businessDateOf } from '../../src/domain/dates';
import { newId } from '../../src/server/db/ids';
import { baOutlets, productPrices, products, promoEvents } from '../../src/server/db/schema';
import { createKpi, createTargets, performanceFor } from '../../src/server/services/kpi';
import { call, configureApi, makeUser, sessionCookie } from './api-helpers';
import { context, createBa, createOutlet, createRegion, rawSale, rawShift } from './fixtures';
import { openConnections } from './helpers';

/** Revision 10 (D172 to D175): rupiah value and its KPI, the event calendar, the DA analysis. */
const { appDb: db } = openConnections();
beforeAll(configureApi);

const today = businessDateOf(new Date());

/** A priced product that is not on sale, so the shared catalog (count lists) does not grow. */
async function priced(rrpIdr: number) {
  const id = newId();
  const tag = id.slice(-8);
  await db.insert(products).values({
    id,
    range: 'REV10',
    name: `Harga ${tag}`,
    guardianName: `GUARD HARGA ${tag}`,
    channel: 'RETAIL',
    rrpIdr,
    isActive: false,
  });
  return id;
}

async function world() {
  const region = await createRegion(db);
  const mine = await createOutlet(db, region.id);
  const other = await createOutlet(db, region.id);
  const ba = await createBa(db, region.id);
  const manager = await makeUser(db, { role: 'MANAGER' });
  const spv = await makeUser(db, { role: 'SPV' });
  await db.insert(baOutlets).values({ baId: ba.id, outletId: mine.id });
  return { region, mine, other, ba, manager, spv };
}

async function soldToday(w: Awaited<ReturnType<typeof world>>, items: Array<[string, number]>) {
  const shiftId = await rawShift(db, {
    baId: w.ba.id,
    outletId: w.mine.id,
    date: today,
    status: 'OPEN',
  });
  const sale = (extra: { voided?: boolean } = {}) =>
    rawSale(db, {
      shiftId,
      baId: w.ba.id,
      outletId: w.mine.id,
      date: today,
      at: new Date(),
      items,
      ...extra,
    });
  await sale();
  await sale({ voided: true });
  return shiftId;
}

describe('rupiah value and the nominal KPI', () => {
  it('keeps old sales at the price of their day and measures a Rp 20.000.000 monthly target', async () => {
    const w = await world();
    const serum = await priced(710_000);
    await soldToday(w, [[serum, 2]]);

    const ctx = context(w.manager.id);
    const kpi = await createKpi(
      db,
      ctx,
      { name: `Nominal ${w.ba.username}`, metric: 'nominal_transaksi', period: 'MONTHLY' },
      new Date(),
    );
    await createTargets(
      db,
      ctx,
      {
        seriesId: kpi.seriesId,
        scope: 'BA',
        baIds: [w.ba.id],
        outletIds: [],
        value: 20_000_000,
        weight: 1,
        capPct: 100,
        proportional: false,
      },
      new Date(),
    );
    const mine = async () =>
      (await performanceFor(db, w.ba.id, new Date())).monthly.items.find(
        (i) => i.seriesId === kpi.seriesId,
      );
    // the voided sale does not count
    expect(await mine()).toMatchObject({ actual: 1_420_000, target: 20_000_000 });

    // a price set today applies to today's sales; yesterday's price stays on record
    await db.update(products).set({ rrpIdr: 800_000 }).where(eq(products.id, serum));
    expect(await mine()).toMatchObject({ actual: 1_600_000 });
    const history = await db.select().from(productPrices).where(eq(productPrices.productId, serum));
    expect(history.map((h) => h.priceIdr).sort()).toEqual([710_000, 800_000]);
    await expect(
      db.delete(productPrices).where(eq(productPrices.productId, serum)),
    ).rejects.toThrow();
  });

  it('refuses a count target above a million but allows it for rupiah', async () => {
    const w = await world();
    const ctx = context(w.manager.id);
    const units = await createKpi(
      db,
      ctx,
      { name: `Unit ${w.ba.username}`, metric: 'unit_terjual', period: 'MONTHLY' },
      new Date(),
    );
    await expect(
      createTargets(
        db,
        ctx,
        {
          seriesId: units.seriesId,
          scope: 'BA',
          baIds: [w.ba.id],
          outletIds: [],
          value: 2_000_000,
          weight: 1,
          capPct: 100,
          proportional: false,
        },
        new Date(),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });
});

describe('the event calendar', () => {
  const body = (outletIds: string[], extra: Record<string, unknown> = {}) => ({
    name: 'Beautyfest',
    startDate: today,
    endDate: addDays(today, 1),
    outletIds,
    promoTypes: ['WORKSHOP'],
    ...extra,
  });

  it('lets a DA add events at their own stores only, and change only their own', async () => {
    const w = await world();
    const da = await sessionCookie(db, w.ba);
    const spv = await sessionCookie(db, w.spv);

    const refused = await call('POST', '/events', { cookie: da, body: body([w.other.id]) });
    expect([refused.status, refused.body.code]).toEqual([403, 'OUTLET_NOT_ALLOWED']);

    const own = await call('POST', '/events', { cookie: da, body: body([w.mine.id]) });
    expect(own.status).toBe(201);
    const staff = await call('POST', '/events', {
      cookie: spv,
      body: body([w.other.id], { name: 'Hanya toko lain' }),
    });
    expect(staff.status).toBe(201);
    const shared = await call('POST', '/events', {
      cookie: spv,
      body: body([w.mine.id, w.other.id], { name: 'Dua toko' }),
    });

    const seen = await call('GET', '/events', { cookie: da, query: { from: today, to: today } });
    const names = seen.body.items.map((e: { name: string }) => e.name);
    expect(names).toContain('Dua toko');
    expect(names).not.toContain('Hanya toko lain');
    const both = seen.body.items.find((e: { id: string }) => e.id === shared.body.id);
    // the DA sees only their own store of a shared event, and may not change it
    expect(both.outlets.map((o: { id: string }) => o.id)).toEqual([w.mine.id]);
    expect(both.canEdit).toBe(false);
    const change = await call('PUT', '/events/{id}', {
      cookie: da,
      params: { id: shared.body.id },
      body: body([w.mine.id]),
    });
    expect(change.status).toBe(403);

    const removed = await call('DELETE', '/events/{id}', {
      cookie: spv,
      params: { id: own.body.id },
    });
    expect(removed.status).toBe(200);
    const [row] = await db.select().from(promoEvents).where(eq(promoEvents.id, own.body.id));
    expect(row?.deletedAt).not.toBeNull();
    const after = await call('GET', '/events', { cookie: da, query: { from: today, to: today } });
    expect(after.body.items.some((e: { id: string }) => e.id === own.body.id)).toBe(false);
  });

  it('asks for a name for "Lainnya" and a percentage for every product on sale', async () => {
    const w = await world();
    const cookie = await sessionCookie(db, w.manager);
    const other = await call('POST', '/events', {
      cookie,
      body: body([w.mine.id], { promoTypes: ['LAINNYA'] }),
    });
    expect(other.status).toBe(400);
    const missing = await call('POST', '/events', {
      cookie,
      body: body([w.mine.id], { promoTypes: ['DISKON'], discounts: [] }),
    });
    // with an empty catalog there is nothing to fill in, otherwise the request is refused
    const options = await call('GET', '/events/options', { cookie });
    expect(missing.status).toBe(options.body.products.length > 0 ? 400 : 201);
    // other files add products while this one runs: send again with a fresh list when it changed
    let saved: Awaited<ReturnType<typeof call>> | null = null;
    for (let attempt = 0; attempt < 5 && saved?.status !== 201; attempt++) {
      const fresh = await call('GET', '/events/options', { cookie });
      saved = await call('POST', '/events', {
        cookie,
        body: body([w.mine.id], {
          promoTypes: ['DISKON', 'GWP'],
          discounts: fresh.body.products.map((p: { id: string }) => ({
            productId: p.id,
            percent: 15,
          })),
        }),
      });
    }
    expect(saved?.status).toBe(201);
    expect(saved?.body.promoTypes).toEqual(['DISKON', 'GWP']);
    expect(saved?.body.discounts.every((x: { percent: number }) => x.percent === 15)).toBe(true);
  });
});

describe('the DA analysis', () => {
  it("answers with the DA's own figures, shows staff any DA, and downloads them", async () => {
    const w = await world();
    const balm = await priced(470_000);
    await soldToday(w, [[balm, 3]]);
    const da = await sessionCookie(db, w.ba);
    const spv = await sessionCookie(db, w.spv);
    const query = { from: today, to: today };

    const own = await call('GET', '/performance/analytics', { cookie: da, query });
    expect(own.status).toBe(200);
    expect(own.body.totals).toMatchObject({ valueIdr: 1_410_000, units: 3, transactions: 1 });
    expect(own.body.log).toHaveLength(2);
    expect(own.body.stores[0]).toMatchObject({ outletId: w.mine.id, activeDays: 1 });

    const seen = await call('GET', '/analytics/da/{id}', {
      cookie: spv,
      params: { id: w.ba.id },
      query,
    });
    expect(seen.body.totals).toEqual(own.body.totals);
    const notDa = await call('GET', '/analytics/da/{id}', {
      cookie: spv,
      params: { id: w.manager.id },
      query,
    });
    expect(notDa.status).toBe(404);
    const refused = await call('GET', '/analytics/da/{id}', {
      cookie: da,
      params: { id: w.ba.id },
      query,
    });
    expect(refused.status).toBe(403);

    for (const [path, cookie, extra] of [
      ['/performance/analytics/export', da, {}],
      ['/exports/{kind}', spv, { format: 'xlsx', baId: w.ba.id }],
    ] as const) {
      const file = await call('GET', path, {
        cookie,
        params: { kind: 'nominal-penjualan' },
        query: { ...query, ...extra },
      });
      expect(file.status, path).toBe(200);
      expect(file.headers.get('content-type')).toContain('spreadsheetml');
    }
    for (const kind of ['capaian-da', 'event-promo', 'event-diskon']) {
      const file = await call('GET', '/exports/{kind}', {
        cookie: spv,
        params: { kind },
        query: { ...query, format: 'csv' },
      });
      expect(file.status, kind).toBe(200);
    }
  });
});
