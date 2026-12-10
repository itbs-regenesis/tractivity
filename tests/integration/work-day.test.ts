import { eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { type BusinessDate, businessDateOf, startOfBusinessDate } from '../../src/domain/dates';
import { AppError } from '../../src/domain/errors';
import { auditLog, saleItems, sales, shifts } from '../../src/server/db/schema';
import {
  correctSale,
  createSale,
  createSaleForShift,
  getSale,
  listSales,
  voidSale,
} from '../../src/server/services/sales';
import { updateSettings } from '../../src/server/services/settings';
import {
  closeShift,
  getToday,
  listHistory,
  openShift,
  reopenShift,
  suggestOpening,
  updateCounts,
} from '../../src/server/services/shifts';
import { call, configureApi, makeUser, sessionCookie, type TestUser } from './api-helpers';
import {
  activeProductIds,
  actorOf,
  allCounts,
  context,
  createBa,
  createOutlet,
  createProducts,
  createRegion,
  open,
  pinToMidday,
} from './fixtures';
import { openConnections } from './helpers';

const { appDb: db } = openConnections();
beforeAll(configureApi);

/** A clock time on a business date in Jakarta, as an instant. */
const at = (date: string, clock: string): Date => {
  const [h = 0, m = 0] = clock.split(':').map(Number);
  return new Date(startOfBusinessDate(date as BusinessDate).getTime() + (h * 60 + m) * 60_000);
};
const iso = (d: Date) => d.toISOString();
const code = async (run: () => Promise<unknown>): Promise<string> => {
  try {
    await run();
  } catch (error) {
    if (error instanceof AppError) return error.code;
    throw error;
  }
  return 'OK';
};

type World = Awaited<ReturnType<typeof world>>;
async function world() {
  const region = await createRegion(db);
  const foreign = await createRegion(db);
  const [o1, o2, closedOutlet] = [
    await createOutlet(db, region.id),
    await createOutlet(db, region.id),
    await createOutlet(db, region.id, { isActive: false }),
  ];
  const foreignOutlet = await createOutlet(db, foreign.id);
  const a = await createBa(db, region.id);
  const b = await createBa(db, region.id);
  const manager = await makeUser(db, { role: 'MANAGER' });
  await createProducts(db, 4);
  const ids = await activeProductIds(db);
  return { region, o1, o2, closedOutlet, foreignOutlet, a, b, manager, ids };
}

const sale = (
  w: World,
  ba: TestUser,
  lines: Array<[number, number]>,
  extra: { clientTime?: Date; clientUuid?: string; now?: Date } = {},
) =>
  createSale(
    db,
    context(ba.id),
    actorOf(ba),
    {
      clientUuid: extra.clientUuid ?? crypto.randomUUID(),
      clientTime: extra.clientTime,
      items: lines.map(([i, qty]) => ({ productId: w.ids[i] as string, qty })),
    },
    extra.now ?? new Date(),
  );

describe('opening the work day', () => {
  it('a DA without a region cannot start, and sees no outlets', async () => {
    const w = await world();
    const lonely = await makeUser(db, { role: 'BA' });
    expect((await getToday(db, actorOf(lonely), new Date())).region).toBeNull();
    expect(await code(() => open(db, lonely, w.o1.id))).toBe('NO_REGION');
  });

  it('starts at an outlet of the own region with the opening count and keeps the numbers', async () => {
    const w = await world();
    const shift = await open(db, w.a, w.o1.id, { qty: 6 });
    expect(shift).toMatchObject({
      status: 'OPEN',
      outletId: w.o1.id,
      baId: w.a.id,
      businessDate: businessDateOf(new Date()),
    });
    const cookie = await sessionCookie(db, w.a);
    const detail = await call('GET', '/shifts/{id}', { cookie, params: { id: shift.id } });
    expect(detail.body.opening).toHaveLength(w.ids.length);
    expect(detail.body.opening.every((c: { qty: number }) => c.qty === 6)).toBe(true);
    expect(detail.body.closing).toEqual([]);
  });

  it('sending the same request again returns the same work day, not an error and not a second one', async () => {
    const w = await world();
    const clientUuid = crypto.randomUUID();
    const first = await open(db, w.a, w.o1.id, { clientUuid });
    const again = await open(db, w.a, w.o1.id, { clientUuid });
    expect(again.id).toBe(first.id);
    const rows = await db.select().from(shifts).where(eq(shifts.baId, w.a.id));
    expect(rows).toHaveLength(1);
  });

  it('one work day per DA and one DA per outlet per day', async () => {
    const w = await world();
    await open(db, w.a, w.o1.id);
    expect(await code(() => open(db, w.a, w.o2.id))).toBe('SHIFT_EXISTS');
    expect(await code(() => open(db, w.b, w.o1.id))).toBe('OUTLET_TAKEN');
    await open(db, w.b, w.o2.id); // another outlet is fine
  });

  it('two DA racing for the same outlet: exactly one wins', async () => {
    const w = await world();
    const results = await Promise.all([w.a, w.b].map((ba) => code(() => open(db, ba, w.o1.id))));
    expect(results.filter((r) => r === 'OK')).toHaveLength(1);
    expect(results.filter((r) => r === 'OUTLET_TAKEN')).toHaveLength(1);
  });

  it('refuses outlets of another region and inactive outlets', async () => {
    const w = await world();
    expect(await code(() => open(db, w.a, w.foreignOutlet.id))).toBe('OUTLET_NOT_ALLOWED');
    expect(await code(() => open(db, w.a, w.closedOutlet.id))).toBe('OUTLET_NOT_ALLOWED');
  });

  it('marks outlets used today by another DA in the outlet list', async () => {
    const w = await world();
    await open(db, w.b, w.o1.id);
    const today = await getToday(db, actorOf(w.a), new Date());
    expect(today.outlets.find((o) => o.id === w.o1.id)?.takenByOther).toBe(true);
    expect(today.outlets.find((o) => o.id === w.o2.id)?.takenByOther).toBe(false);
    expect(today.outlets.some((o) => o.id === w.closedOutlet.id)).toBe(false);
  });

  it('needs a count for every active product, within the limits', async () => {
    const w = await world();
    const counts = await allCounts(db, 6);
    const missing = counts.slice(1);
    const cookie = await sessionCookie(db, w.a);
    const body = (c: unknown) => ({
      clientUuid: crypto.randomUUID(),
      outletId: w.o1.id,
      counts: c,
    });

    const incomplete = await call('POST', '/shifts/open', { cookie, body: body(missing) });
    expect([incomplete.status, incomplete.body.code]).toEqual([400, 'COUNT_INCOMPLETE']);
    expect(incomplete.body.details.missing).toEqual([counts[0]?.productId]);

    const tooMany = await call('POST', '/shifts/open', {
      cookie,
      body: body(counts.map((c, i) => (i === 0 ? { ...c, qty: 1000 } : c))),
    });
    expect([tooMany.status, tooMany.body.code]).toEqual([400, 'VALIDATION_FAILED']);

    const negative = await call('POST', '/shifts/open', {
      cookie,
      body: body(counts.map((c, i) => (i === 0 ? { ...c, qty: -1 } : c))),
    });
    expect(negative.status).toBe(400);

    const unknown = await call('POST', '/shifts/open', {
      cookie,
      body: body([...counts, { productId: crypto.randomUUID(), qty: 1 }]),
    });
    expect(unknown.body.code).toBe('VALIDATION_FAILED');
    const fraction = await call('POST', '/shifts/open', {
      cookie,
      body: body(counts.map((c, i) => (i === 0 ? { ...c, qty: 1.5 } : c))),
    });
    expect(fraction.status).toBe(400);

    // nothing was created by any of those
    expect(await db.select().from(shifts).where(eq(shifts.baId, w.a.id))).toHaveLength(0);
  });

  it('the stock limit is a setting', async () => {
    const w = await world();
    await updateSettings(db, context(w.manager.id), { max_stock_qty: 20 }, 'MANAGER');
    try {
      const counts = await allCounts(db, 6);
      const cookie = await sessionCookie(db, w.a);
      const over = await call('POST', '/shifts/open', {
        cookie,
        body: {
          clientUuid: crypto.randomUUID(),
          outletId: w.o1.id,
          counts: counts.map((c, i) => (i === 0 ? { ...c, qty: 21 } : c)),
        },
      });
      expect(over.body.code).toBe('VALIDATION_FAILED');
    } finally {
      await updateSettings(db, context(w.manager.id), { max_stock_qty: 999 }, 'MANAGER');
    }
  });

  it('writes an audit record', async () => {
    const w = await world();
    const shift = await open(db, w.a, w.o1.id);
    const rows = await db.select().from(auditLog).where(eq(auditLog.entityId, shift.id));
    expect(rows.map((r) => r.action)).toContain('shift.opened');
  });
});

describe('selling', () => {
  it('needs an open work day', async () => {
    const w = await world();
    expect(await code(() => sale(w, w.a, [[0, 1]]))).toBe('SHIFT_NOT_OPEN');
  });

  it('records one customer with several items and counts units and transactions', async () => {
    const w = await world();
    await open(db, w.a, w.o1.id);
    const first = await sale(w, w.a, [
      [0, 2],
      [1, 1],
    ]);
    expect(first).toMatchObject({ units: 3, voidedAt: null, baId: w.a.id, outletId: w.o1.id });
    expect(first.items.map((i) => i.qty).sort()).toEqual([1, 2]);
    await sale(w, w.a, [[2, 4]]);
    const today = await getToday(db, actorOf(w.a), new Date());
    expect([today.units, today.transactions]).toEqual([7, 2]);
  });

  it('takes the time from the server', async () => {
    const w = await world();
    await open(db, w.a, w.o1.id);
    const now = new Date();
    const saved = await sale(w, w.a, [[0, 1]], { now });
    expect(saved.serverTime).toBe(iso(now));
  });

  it('is idempotent: the same client id never makes a second sale', async () => {
    const w = await world();
    await open(db, w.a, w.o1.id);
    const clientUuid = crypto.randomUUID();
    const results = await Promise.all([1, 2, 3].map(() => sale(w, w.a, [[0, 2]], { clientUuid })));
    const x = results[0] as (typeof results)[number];
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    const rows = await db.select().from(sales).where(eq(sales.clientUuid, clientUuid));
    expect(rows).toHaveLength(1);
    const items = await db.select().from(saleItems).where(eq(saleItems.saleId, x.id));
    expect(items).toHaveLength(1);
  });

  it('a client id used by somebody else is a conflict, not a leak', async () => {
    const w = await world();
    await open(db, w.a, w.o1.id);
    await open(db, w.b, w.o2.id);
    const clientUuid = crypto.randomUUID();
    await sale(w, w.a, [[0, 1]], { clientUuid });
    expect(await code(() => sale(w, w.b, [[0, 1]], { clientUuid }))).toBe('CONFLICT');
  });

  it('merges repeated products into one line', async () => {
    const w = await world();
    await open(db, w.a, w.o1.id);
    const saved = await sale(w, w.a, [
      [0, 2],
      [0, 3],
    ]);
    expect(saved.items).toHaveLength(1);
    expect(saved.items[0]?.qty).toBe(5);
  });

  it('limits one product to 50 per sale (a setting), and refuses inactive products', async () => {
    const w = await world();
    await open(db, w.a, w.o1.id);
    expect(await code(() => sale(w, w.a, [[0, 51]]))).toBe('VALIDATION_FAILED');
    await sale(w, w.a, [[0, 50]]);
    const { products } = await import('../../src/server/db/schema');
    const [extra] = await createProducts(db, 1);
    await db
      .update(products)
      .set({ isActive: false })
      .where(eq(products.id, extra as string));
    const err = await call('POST', '/sales', {
      cookie: await sessionCookie(db, w.a),
      body: { clientUuid: crypto.randomUUID(), items: [{ productId: extra, qty: 1 }] },
    });
    expect([err.status, err.body.code]).toEqual([409, 'PRODUCT_INACTIVE']);
    expect(err.body.details.productIds).toEqual([extra]);
  });

  it('a sale made offline in the evening and synced the next morning stays on its own day', async () => {
    const w = await world();
    const day1 = '2026-03-10';
    const day2 = '2026-03-11';
    await openShift(
      db,
      context(w.a.id),
      actorOf(w.a),
      { clientUuid: crypto.randomUUID(), outletId: w.o1.id, counts: await allCounts(db, 6) },
      at(day1, '09:00'),
    );
    const saved = await sale(w, w.a, [[0, 1]], {
      clientTime: at(day1, '20:00'),
      now: at(day2, '08:30'),
    });
    expect(saved.businessDate).toBe(day1);
    expect(saved.clientTime).toBe(iso(at(day1, '20:00')));
    expect(saved.serverTime).toBe(iso(at(day2, '08:30')));
  });

  it('a device time older than a day is not believed: the server time decides', async () => {
    const w = await world();
    const now = at('2026-03-15', '10:00');
    await openShift(
      db,
      context(w.a.id),
      actorOf(w.a),
      { clientUuid: crypto.randomUUID(), outletId: w.o1.id, counts: await allCounts(db, 6) },
      now,
    );
    const backdated = await sale(w, w.a, [[0, 1]], { clientTime: at('2026-03-12', '10:00'), now });
    expect(backdated.businessDate).toBe('2026-03-15');
    const future = await sale(w, w.a, [[0, 1]], {
      clientTime: new Date(now.getTime() + 3_600_000),
      now,
    });
    expect(future.businessDate).toBe('2026-03-15');
    // and with no work day on the date the device claims, it is simply the server day that counts
    expect(
      await code(() => sale(w, w.b, [[0, 1]], { clientTime: at('2026-03-15', '09:00'), now })),
    ).toBe('SHIFT_NOT_OPEN');
  });

  it('the business day follows Jakarta, also across the UTC date line', async () => {
    const w = await world();
    // 23:30 Jakarta on 20 March is 16:30 UTC on 20 March; 00:30 on 21 March is 17:30 UTC on the 20th
    const lateNight = at('2026-03-20', '23:30');
    const afterMidnight = at('2026-03-21', '00:30');
    expect(lateNight.toISOString().slice(0, 10)).toBe('2026-03-20');
    expect(afterMidnight.toISOString().slice(0, 10)).toBe('2026-03-20');
    await openShift(
      db,
      context(w.a.id),
      actorOf(w.a),
      { clientUuid: crypto.randomUUID(), outletId: w.o1.id, counts: await allCounts(db, 6) },
      at('2026-03-20', '10:00'),
    );
    expect((await sale(w, w.a, [[0, 1]], { now: lateNight })).businessDate).toBe('2026-03-20');
    expect(await code(() => sale(w, w.a, [[0, 1]], { now: afterMidnight }))).toBe('SHIFT_NOT_OPEN');
  });
});

describe('voiding', () => {
  it('a DA cancels a fresh sale without a reason, and it no longer counts', async () => {
    const w = await world();
    await open(db, w.a, w.o1.id);
    const now = new Date();
    const saved = await sale(w, w.a, [[0, 3]], { now });
    const voided = await voidSale(
      db,
      context(w.a.id),
      actorOf(w.a),
      saved.id,
      undefined,
      new Date(now.getTime() + 2 * 60_000),
    );
    expect(voided.voidedAt).not.toBeNull();
    expect(voided.voidReason).toBe('Dibatalkan oleh DA');
    expect(voided.voidedByName).toContain(w.a.username);
    const today = await getToday(db, actorOf(w.a), now);
    expect([today.units, today.transactions]).toEqual([0, 0]);
    expect(
      await code(() => voidSale(db, context(w.a.id), actorOf(w.a), saved.id, undefined, now)),
    ).toBe('ALREADY_VOIDED');
  });

  it('after the window the same day it needs a reason', async () => {
    pinToMidday();
    const w = await world();
    await open(db, w.a, w.o1.id);
    const now = new Date();
    const saved = await sale(w, w.a, [[0, 1]], { now: new Date(now.getTime() - 20 * 60_000) });
    expect(
      await code(() => voidSale(db, context(w.a.id), actorOf(w.a), saved.id, undefined, now)),
    ).toBe('VALIDATION_FAILED');
    const done = await voidSale(
      db,
      context(w.a.id),
      actorOf(w.a),
      saved.id,
      'salah input produk',
      now,
    );
    expect(done.voidReason).toBe('salah input produk');
  });

  it('the window is a setting', async () => {
    pinToMidday();
    const w = await world();
    await open(db, w.a, w.o1.id);
    await updateSettings(db, context(w.manager.id), { cancel_window_minutes: 30 }, 'MANAGER');
    try {
      const now = new Date();
      const saved = await sale(w, w.a, [[0, 1]], { now: new Date(now.getTime() - 20 * 60_000) });
      expect(
        (await voidSale(db, context(w.a.id), actorOf(w.a), saved.id, undefined, now)).voidedAt,
      ).not.toBeNull();
    } finally {
      await updateSettings(db, context(w.manager.id), { cancel_window_minutes: 5 }, 'MANAGER');
    }
  });

  it('not another DA sale, and not on a later day', async () => {
    const w = await world();
    await open(db, w.a, w.o1.id);
    await open(db, w.b, w.o2.id);
    const now = new Date();
    const saved = await sale(w, w.a, [[0, 1]], { now });
    expect(
      await code(() =>
        voidSale(db, context(w.b.id), actorOf(w.b), saved.id, 'bukan milik saya', now),
      ),
    ).toBe('VOID_NOT_ALLOWED');
    const tomorrow = new Date(now.getTime() + 26 * 3_600_000);
    expect(
      await code(() => voidSale(db, context(w.a.id), actorOf(w.a), saved.id, 'kemarin', tomorrow)),
    ).toBe('VOID_NOT_ALLOWED');
  });

  it('a Manager voids any sale of any day, but only with a reason', async () => {
    const w = await world();
    await open(db, w.a, w.o1.id);
    const saved = await sale(w, w.a, [[0, 1]]);
    const later = new Date(Date.now() + 5 * 24 * 3_600_000);
    expect(
      await code(() =>
        voidSale(db, context(w.manager.id), actorOf(w.manager), saved.id, undefined, later),
      ),
    ).toBe('VALIDATION_FAILED');
    const done = await voidSale(
      db,
      context(w.manager.id),
      actorOf(w.manager),
      saved.id,
      'diminta Guardian',
      later,
    );
    expect(done.voidReason).toBe('diminta Guardian');
    const audit = await db.select().from(auditLog).where(eq(auditLog.entityId, saved.id));
    const voidEntry = audit.find((a) => a.action === 'sale.voided');
    expect(voidEntry).toMatchObject({ actorUserId: w.manager.id, reason: 'diminta Guardian' });
  });

  it('a voided sale stays in the table with all its lines', async () => {
    const w = await world();
    await open(db, w.a, w.o1.id);
    const saved = await sale(w, w.a, [
      [0, 2],
      [1, 1],
    ]);
    await voidSale(db, context(w.a.id), actorOf(w.a), saved.id, undefined, new Date());
    expect(await db.select().from(saleItems).where(eq(saleItems.saleId, saved.id))).toHaveLength(2);
    expect((await getSale(db, actorOf(w.a), saved.id)).items).toHaveLength(2);
  });
});

describe('closing the day', () => {
  it('needs a full count, closes once, and closing again with the same numbers is fine', async () => {
    const w = await world();
    const shift = await open(db, w.a, w.o1.id);
    const counts = await allCounts(db, 4);
    expect(
      await code(() =>
        closeShift(
          db,
          context(w.a.id),
          actorOf(w.a),
          { shiftId: shift.id, counts: counts.slice(1) },
          new Date(),
        ),
      ),
    ).toBe('COUNT_INCOMPLETE');
    const closed = await closeShift(
      db,
      context(w.a.id),
      actorOf(w.a),
      { shiftId: shift.id, counts },
      new Date(),
    );
    expect(closed.status).toBe('CLOSED');
    expect(closed.closedAt).not.toBeNull();
    const again = await closeShift(
      db,
      context(w.a.id),
      actorOf(w.a),
      { shiftId: shift.id, counts },
      new Date(),
    );
    expect(again.status).toBe('CLOSED');
    const different = counts.map((c, i) => (i === 0 ? { ...c, qty: 1 } : c));
    expect(
      await code(() =>
        closeShift(
          db,
          context(w.a.id),
          actorOf(w.a),
          { shiftId: shift.id, counts: different },
          new Date(),
        ),
      ),
    ).toBe('SHIFT_CLOSED');
  });

  it("nobody closes somebody else's day", async () => {
    const w = await world();
    const shift = await open(db, w.a, w.o1.id);
    expect(
      await code(() =>
        closeShift(
          db,
          context(w.b.id),
          actorOf(w.b),
          { shiftId: shift.id, counts: [] },
          new Date(),
        ),
      ),
    ).toBe('NOT_FOUND');
  });

  it('after closing no sale can be added by the DA', async () => {
    const w = await world();
    const shift = await open(db, w.a, w.o1.id);
    await closeShift(
      db,
      context(w.a.id),
      actorOf(w.a),
      { shiftId: shift.id, counts: await allCounts(db, 2) },
      new Date(),
    );
    expect(await code(() => sale(w, w.a, [[0, 1]]))).toBe('SHIFT_CLOSED');
  });

  it('the next opening starts from the last closing count at that outlet', async () => {
    const w = await world();
    expect(await suggestOpening(db, w.o2.id)).toEqual({
      counts: [],
      source: 'NONE',
      fromDate: null,
    });
    const day1 = '2026-04-01';
    const shift = await openShift(
      db,
      context(w.a.id),
      actorOf(w.a),
      { clientUuid: crypto.randomUUID(), outletId: w.o2.id, counts: await allCounts(db, 6) },
      at(day1, '09:00'),
    );
    await closeShift(
      db,
      context(w.a.id),
      actorOf(w.a),
      { shiftId: shift.id, counts: await allCounts(db, (i) => i + 1) },
      at(day1, '21:00'),
    );
    const suggestion = await suggestOpening(db, w.o2.id);
    expect(suggestion.source).toBe('LAST_CLOSING');
    expect(suggestion.fromDate).toBe(day1);
    expect(suggestion.counts.map((c) => c.qty).sort((x, y) => x - y)).toEqual(
      (await activeProductIds(db)).map((_, i) => i + 1),
    );
  });

  it('an older work day that was never closed is offered for closing', async () => {
    const w = await world();
    const yesterday = new Date(Date.now() - 36 * 3_600_000);
    await openShift(
      db,
      context(w.a.id),
      actorOf(w.a),
      { clientUuid: crypto.randomUUID(), outletId: w.o1.id, counts: await allCounts(db, 6) },
      yesterday,
    );
    const today = await getToday(db, actorOf(w.a), new Date());
    expect(today.staleShift?.businessDate).toBe(businessDateOf(yesterday));
    expect(today.shift).toBeNull();
  });
});

describe('corrections', () => {
  it('a DA can fix the opening count of an open day, never the closing count', async () => {
    const w = await world();
    const shift = await open(db, w.a, w.o1.id);
    const fixed = await allCounts(db, 9);
    const done = await updateCounts(
      db,
      context(w.a.id),
      actorOf(w.a),
      shift.id,
      { kind: 'BUKA', counts: fixed },
      new Date(),
    );
    expect(done.opening.every((c) => c.qty === 9)).toBe(true);
    expect(
      await code(() =>
        updateCounts(
          db,
          context(w.a.id),
          actorOf(w.a),
          shift.id,
          { kind: 'TUTUP', counts: fixed },
          new Date(),
        ),
      ),
    ).toBe('SHIFT_CLOSED');
    await closeShift(
      db,
      context(w.a.id),
      actorOf(w.a),
      { shiftId: shift.id, counts: await allCounts(db, 1) },
      new Date(),
    );
    expect(
      await code(() =>
        updateCounts(
          db,
          context(w.a.id),
          actorOf(w.a),
          shift.id,
          { kind: 'BUKA', counts: fixed },
          new Date(),
        ),
      ),
    ).toBe('SHIFT_CLOSED');
    const audit = await db.select().from(auditLog).where(eq(auditLog.entityId, shift.id));
    const entry = audit.find((a) => a.action === 'shift.counts_corrected');
    expect(((entry?.before ?? { counts: [] }) as { counts: unknown[] }).counts).toHaveLength(
      done.opening.length,
    );
  });

  it('a Manager fixes any count with a reason, and can reopen a closed day', async () => {
    const w = await world();
    const shift = await open(db, w.a, w.o1.id);
    await closeShift(
      db,
      context(w.a.id),
      actorOf(w.a),
      { shiftId: shift.id, counts: await allCounts(db, 1) },
      new Date(),
    );
    const m = actorOf(w.manager);
    expect(
      await code(() =>
        updateCounts(
          db,
          context(w.manager.id),
          m,
          shift.id,
          { kind: 'TUTUP', counts: [] },
          new Date(),
        ),
      ),
    ).toBe('VALIDATION_FAILED');
    const fixed = await updateCounts(
      db,
      context(w.manager.id),
      m,
      shift.id,
      { kind: 'TUTUP', counts: await allCounts(db, 3), reason: 'salah hitung' },
      new Date(),
    );
    expect(fixed.closing.every((c) => c.qty === 3)).toBe(true);
    const reopened = await reopenShift(
      db,
      context(w.manager.id),
      shift.id,
      'DA lupa menghitung rak',
      new Date(),
    );
    expect(reopened).toMatchObject({ status: 'OPEN', closedAt: null });
    expect(
      await code(() => reopenShift(db, context(w.manager.id), shift.id, 'lagi', new Date())),
    ).toBe('CONFLICT');
  });

  it('a Manager corrects a sale by voiding it and recording the right one; the original stays', async () => {
    const w = await world();
    await open(db, w.a, w.o1.id);
    const wrong = await sale(w, w.a, [[0, 5]]);
    const right = await correctSale(
      db,
      context(w.manager.id),
      actorOf(w.manager),
      wrong.id,
      {
        items: [
          { productId: w.ids[0] as string, qty: 2 },
          { productId: w.ids[1] as string, qty: 1 },
        ],
        reason: 'qty salah ketik',
      },
      new Date(),
    );
    expect(right.correctedFrom).toBe(wrong.id);
    expect(right.units).toBe(3);
    expect(right.baId).toBe(w.a.id);
    expect(right.createdByName).toContain(w.manager.username);
    const original = await getSale(db, actorOf(w.manager), wrong.id);
    expect(original.voidedAt).not.toBeNull();
    expect(original.voidReason).toBe('Koreksi: qty salah ketik');
    expect(original.items[0]?.qty).toBe(5); // never edited
    const today = await getToday(db, actorOf(w.a), new Date());
    expect([today.units, today.transactions]).toEqual([3, 1]);
    expect(
      await code(() =>
        correctSale(
          db,
          context(w.manager.id),
          actorOf(w.manager),
          wrong.id,
          { items: [{ productId: w.ids[0] as string, qty: 1 }], reason: 'lagi' },
          new Date(),
        ),
      ),
    ).toBe('ALREADY_VOIDED');
  });

  it('a Manager can add a forgotten sale to a closed day', async () => {
    const w = await world();
    const shift = await open(db, w.a, w.o1.id);
    await closeShift(
      db,
      context(w.a.id),
      actorOf(w.a),
      { shiftId: shift.id, counts: await allCounts(db, 1) },
      new Date(),
    );
    const added = await createSaleForShift(
      db,
      context(w.manager.id),
      actorOf(w.manager),
      {
        shiftId: shift.id,
        items: [{ productId: w.ids[0] as string, qty: 2 }],
        reason: 'lupa dicatat',
      },
      new Date(),
    );
    expect(added).toMatchObject({ baId: w.a.id, shiftId: shift.id, units: 2 });
    const audit = await db.select().from(auditLog).where(eq(auditLog.entityId, added.id));
    expect(audit[0]).toMatchObject({ action: 'sale.created_by_manager', reason: 'lupa dicatat' });
  });
});

describe('reading', () => {
  it('a DA sees only their own sales; a Manager sees everyone and can filter', async () => {
    const w = await world();
    await open(db, w.a, w.o1.id);
    await open(db, w.b, w.o2.id);
    await sale(w, w.a, [[0, 1]]);
    await sale(w, w.b, [[0, 2]]);
    const mine = await listSales(db, { actor: actorOf(w.a), voided: 'include', limit: 50 });
    expect(mine.items.every((s) => s.baId === w.a.id)).toBe(true);
    const spoof = await listSales(db, {
      actor: actorOf(w.a),
      baId: w.b.id,
      voided: 'include',
      limit: 50,
    });
    expect(spoof.items.every((s) => s.baId === w.a.id)).toBe(true);
    const all = await listSales(db, {
      actor: actorOf(w.manager),
      regionId: w.region.id,
      voided: 'include',
      limit: 50,
    });
    expect(new Set(all.items.map((s) => s.baId))).toEqual(new Set([w.a.id, w.b.id]));
    const onlyB = await listSales(db, {
      actor: actorOf(w.manager),
      baId: w.b.id,
      voided: 'include',
      limit: 50,
    });
    expect(onlyB.items.map((s) => s.baId)).toEqual([w.b.id]);
  });

  it('pages through sales without repeating or skipping', async () => {
    const w = await world();
    await open(db, w.a, w.o1.id);
    const start = Date.now();
    for (let i = 0; i < 7; i++) await sale(w, w.a, [[0, 1]], { now: new Date(start + i * 1000) });
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let guard = 0; guard < 10; guard++) {
      const page = await listSales(db, {
        actor: actorOf(w.a),
        voided: 'include',
        limit: 3,
        cursor,
      });
      seen.push(...page.items.map((s) => s.id));
      if (!page.nextCursor) break;
      cursor = page.nextCursor;
    }
    expect(seen).toHaveLength(7);
    expect(new Set(seen).size).toBe(7);
  });

  it('the history shows the own days with totals that leave out voided sales', async () => {
    const w = await world();
    await open(db, w.a, w.o1.id);
    await sale(w, w.a, [[0, 2]]);
    const gone = await sale(w, w.a, [[1, 4]]);
    await voidSale(db, context(w.a.id), actorOf(w.a), gone.id, undefined, new Date());
    const history = await listHistory(db, w.a.id, { limit: 30 });
    expect(history.items).toHaveLength(1);
    expect(history.items[0]).toMatchObject({
      units: 2,
      transactions: 1,
      outletName: w.o1.name,
      status: 'OPEN',
    });
    expect(history.nextBefore).toBeNull();
  });

  it('the routes agree with the services', async () => {
    const w = await world();
    const cookie = await sessionCookie(db, w.a);
    const today = await call('GET', '/today', { cookie });
    expect(today.status).toBe(200);
    expect(today.body.limits).toEqual({
      maxStockQty: 999,
      maxSaleItemQty: 50,
      cancelWindowMinutes: 5,
    });
    expect(today.body.catalogue.length).toBe(w.ids.length);
    const sqlCount = await db.execute(
      sql`select count(*)::int as n from shifts where ba_id = ${w.a.id}`,
    );
    expect((sqlCount as unknown as Array<{ n: number }>)[0]?.n).toBe(0);
  });
});

describe('a counter with stock 0', () => {
  // Guardian may not have restocked: zero is a real count. It must never be treated as missing.
  it('opens the day with some products at 0, through the API, and keeps every zero', async () => {
    const w = await world();
    const cookie = await sessionCookie(db, w.a);
    const counts = await allCounts(db, (i) => (i % 2 === 0 ? 0 : 5));
    const response = await call('POST', '/shifts/open', {
      cookie,
      body: { clientUuid: crypto.randomUUID(), outletId: w.o1.id, counts },
    });
    expect(response.status).toBe(201);
    const detail = await call('GET', '/shifts/{id}', {
      cookie,
      params: { id: response.body.id },
    });
    expect(detail.body.status).toBe('OPEN');
    expect(detail.body.opening).toHaveLength(counts.length);
    const zeros = detail.body.opening.filter((c: { qty: number }) => c.qty === 0);
    expect(zeros).toHaveLength(counts.filter((c) => c.qty === 0).length);

    // today names the products that opened at 0, so the sell list can say so
    const today = await call('GET', '/today', { cookie });
    expect([...today.body.openingZero].sort()).toEqual(
      counts
        .filter((c) => c.qty === 0)
        .map((c) => c.productId)
        .sort(),
    );
  });

  it('opens the day with every product at 0', async () => {
    const w = await world();
    const cookie = await sessionCookie(db, w.a);
    const response = await call('POST', '/shifts/open', {
      cookie,
      body: {
        clientUuid: crypto.randomUUID(),
        outletId: w.o1.id,
        counts: await allCounts(db, 0),
      },
    });
    expect(response.status).toBe(201);
    const today = await call('GET', '/today', { cookie });
    expect(today.body.shift.status).toBe('OPEN');
  });

  it('still allows selling a product whose opening stock was 0', async () => {
    const w = await world();
    await open(db, w.a, w.o1.id, { qty: 0 });
    const result = await sale(w, w.a, [[0, 2]]);
    expect(result.units).toBe(2);
  });

  it('closes at 0, and the next opening starts from those zeros (not from nothing)', async () => {
    const w = await world();
    const first = await open(db, w.a, w.o1.id, { qty: 3 });
    await closeShift(
      db,
      context(w.a.id),
      actorOf(w.a),
      { shiftId: first.id, counts: await allCounts(db, 0) },
      new Date(),
    );
    const suggestion = await suggestOpening(db, w.o1.id);
    expect(suggestion.source).toBe('LAST_CLOSING');
    expect(suggestion.counts).toHaveLength(w.ids.length);
    expect(suggestion.counts.every((c) => c.qty === 0)).toBe(true);
  });

  it('a DA can correct the opening count of an open day down to 0, and a Manager any count', async () => {
    const w = await world();
    const shift = await open(db, w.a, w.o1.id, { qty: 6 });
    const fixed = await updateCounts(
      db,
      context(w.a.id),
      actorOf(w.a),
      shift.id,
      { kind: 'BUKA', counts: await allCounts(db, 0) },
      new Date(),
    );
    expect(fixed.opening.every((c) => c.qty === 0)).toBe(true);

    const cookie = await sessionCookie(db, w.manager);
    const put = await call('PUT', '/shifts/{id}/counts', {
      cookie,
      params: { id: shift.id },
      body: {
        kind: 'BUKA',
        counts: await allCounts(db, (i) => (i === 0 ? 0 : 2)),
        reason: 'hitung ulang',
      },
    });
    expect(put.status).toBe(200);
    expect(put.body.opening.find((c: { productId: string }) => c.productId === w.ids[0]).qty).toBe(
      0,
    );
  });

  it('still refuses negative, fractional and too large counts', async () => {
    const w = await world();
    const cookie = await sessionCookie(db, w.a);
    for (const bad of [-1, 0.5, 100000]) {
      const counts = await allCounts(db, (i) => (i === 0 ? bad : 0));
      const response = await call('POST', '/shifts/open', {
        cookie,
        body: { clientUuid: crypto.randomUUID(), outletId: w.o1.id, counts },
      });
      expect(response.status, `qty ${bad}`).toBe(400);
    }
  });
});
