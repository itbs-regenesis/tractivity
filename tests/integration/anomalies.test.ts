import { and, eq, like } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { type BusinessDate, startOfBusinessDate, type YearMonth } from '../../src/domain/dates';
import { anomalyFlags, auditLog } from '../../src/server/db/schema';
import {
  anomalySummary,
  listAnomalies,
  markAnomaly,
  recomputeOutliers,
  recomputeRange,
  recomputeShift,
  runAnomalyJob,
} from '../../src/server/services/anomalies';
import { createSale, voidSale } from '../../src/server/services/sales';
import { updateSettings } from '../../src/server/services/settings';
import { closeShift, openShift } from '../../src/server/services/shifts';
import { call, configureApi, makeUser, sessionCookie } from './api-helpers';
import {
  activeProductIds,
  actorOf,
  allCounts,
  context,
  createBa,
  createOutlet,
  createProducts,
  createRegion,
  rawSale,
  rawShift,
} from './fixtures';
import { openConnections } from './helpers';

const { appDb: db } = openConnections();
beforeAll(configureApi);

const at = (date: string, clock: string): Date => {
  const [h = 0, m = 0, s = 0] = clock.split(':').map(Number);
  return new Date(
    startOfBusinessDate(date as BusinessDate).getTime() + ((h * 60 + m) * 60 + s) * 1000,
  );
};
const NOW = at('2026-06-10', '22:30');
const detailOf = <T>(row: { detail: unknown } | undefined): T => (row?.detail ?? {}) as T;

async function setup(outletHours: { opensAt?: string; closesAt?: string } = {}) {
  const region = await createRegion(db);
  const outlet = await createOutlet(db, region.id, outletHours);
  const ba = await createBa(db, region.id);
  const [p1, p2] = (await createProducts(db, 2)) as [string, string];
  return { region, outlet, ba, p1, p2 };
}
type S = Awaited<ReturnType<typeof setup>>;

async function flagsFor(shiftId: string) {
  return db
    .select()
    .from(anomalyFlags)
    .where(like(anomalyFlags.dedupeKey, `%:${shiftId}`));
}
const kinds = async (shiftId: string) => (await flagsFor(shiftId)).map((f) => f.kind).sort();

async function day(
  s: S,
  date: string,
  opts: {
    opening?: Array<[string, number]>;
    closing?: Array<[string, number]>;
    status?: 'OPEN' | 'CLOSED';
  } = {},
) {
  return rawShift(db, {
    baId: s.ba.id,
    outletId: s.outlet.id,
    date,
    status: opts.status ?? 'CLOSED',
    opening: opts.opening ?? [
      [s.p1, 6],
      [s.p2, 6],
    ],
    closing: opts.closing ?? [
      [s.p1, 6],
      [s.p2, 6],
    ],
  });
}

describe('rules on stored work days', () => {
  it('a clean day has no flags', async () => {
    const s = await setup();
    const shiftId = await day(s, '2026-06-10', {
      closing: [
        [s.p1, 4],
        [s.p2, 6],
      ],
    });
    await rawSale(db, {
      shiftId,
      baId: s.ba.id,
      outletId: s.outlet.id,
      date: '2026-06-10',
      at: at('2026-06-10', '12:00'),
      items: [[s.p1, 2]],
    });
    expect(await recomputeShift(db, shiftId, NOW)).toBe(0);
    expect(await kinds(shiftId)).toEqual([]);
  });

  it('closing above opening is "stock added", and those products are left out of the claim check', async () => {
    const s = await setup();
    const shiftId = await day(s, '2026-06-10', {
      closing: [
        [s.p1, 10],
        [s.p2, 6],
      ],
    });
    await rawSale(db, {
      shiftId,
      baId: s.ba.id,
      outletId: s.outlet.id,
      date: '2026-06-10',
      at: at('2026-06-10', '12:00'),
      items: [[s.p1, 9]],
    });
    await recomputeShift(db, shiftId, NOW);
    expect(await kinds(shiftId)).toEqual(['STOK_BERTAMBAH']);
    const [flag] = await flagsFor(shiftId);
    expect(flag?.detail).toEqual({ products: [{ productId: s.p1, added: 4 }] });
    expect(flag).toMatchObject({
      baId: s.ba.id,
      outletId: s.outlet.id,
      businessDate: '2026-06-10',
      status: 'BARU',
    });
  });

  it('a claim above the stock drop is flagged, with the numbers', async () => {
    const s = await setup();
    const shiftId = await day(s, '2026-06-10', {
      closing: [
        [s.p1, 4],
        [s.p2, 6],
      ],
    });
    await rawSale(db, {
      shiftId,
      baId: s.ba.id,
      outletId: s.outlet.id,
      date: '2026-06-10',
      at: at('2026-06-10', '12:00'),
      items: [[s.p1, 5]],
    });
    await recomputeShift(db, shiftId, NOW);
    const [flag] = await flagsFor(shiftId);
    expect(flag?.kind).toBe('KLAIM_MELEBIHI_SELISIH');
    expect(flag?.detail).toEqual({ products: [{ productId: s.p1, claimed: 5, drop: 2 }] });
  });

  it('5 sales within 60 seconds are flagged, 4 are not; the thresholds are settings', async () => {
    const s = await setup();
    const manager = await makeUser(db, { role: 'MANAGER' });
    const shiftId = await day(s, '2026-06-10', {
      closing: [
        [s.p1, 0],
        [s.p2, 6],
      ],
    });
    for (let i = 0; i < 4; i++) {
      await rawSale(db, {
        shiftId,
        baId: s.ba.id,
        outletId: s.outlet.id,
        date: '2026-06-10',
        at: at('2026-06-10', `12:00:${String(i * 10).padStart(2, '0')}`),
        items: [[s.p1, 1]],
      });
    }
    await recomputeShift(db, shiftId, NOW);
    expect(await kinds(shiftId)).toEqual([]);
    await rawSale(db, {
      shiftId,
      baId: s.ba.id,
      outletId: s.outlet.id,
      date: '2026-06-10',
      at: at('2026-06-10', '12:00:45'),
      items: [[s.p1, 1]],
    });
    await recomputeShift(db, shiftId, NOW);
    expect(await kinds(shiftId)).toEqual(['TRANSAKSI_BERUNTUN']);
    await updateSettings(db, context(manager.id), { burst_count: 8 }, 'MANAGER');
    try {
      await recomputeShift(db, shiftId, NOW);
      expect((await flagsFor(shiftId))[0]?.status).toBe('ABAIKAN'); // no longer found: resolved by itself
    } finally {
      await updateSettings(db, context(manager.id), { burst_count: 5 }, 'MANAGER');
    }
  });

  it('sales outside 08:00 to 22:00 are flagged, or outside the outlet own hours when it has them', async () => {
    const s = await setup();
    const early = await day(s, '2026-06-10');
    await rawSale(db, {
      shiftId: early,
      baId: s.ba.id,
      outletId: s.outlet.id,
      date: '2026-06-10',
      at: at('2026-06-10', '07:30'),
      items: [[s.p1, 1]],
    });
    await recomputeShift(db, early, NOW);
    expect(await kinds(early)).toContain('DI_LUAR_JAM');
    const [flag] = (await flagsFor(early)).filter((f) => f.kind === 'DI_LUAR_JAM');
    expect(flag?.detail).toMatchObject({ count: 1, from: '08:00', to: '22:00' });

    const own = await setup({ opensAt: '10:00', closesAt: '21:00' });
    const shiftId = await day(own, '2026-06-10', {
      closing: [
        [own.p1, 5],
        [own.p2, 6],
      ],
    });
    await rawSale(db, {
      shiftId,
      baId: own.ba.id,
      outletId: own.outlet.id,
      date: '2026-06-10',
      at: at('2026-06-10', '09:30'),
      items: [[own.p1, 1]],
    });
    await recomputeShift(db, shiftId, NOW);
    expect(await kinds(shiftId)).toEqual(['DI_LUAR_JAM']);
    expect((await flagsFor(shiftId))[0]?.detail).toMatchObject({ from: '10:00', to: '21:00' });
  });

  it('device and server time more than 30 minutes apart are a delayed sync', async () => {
    const s = await setup();
    const shiftId = await day(s, '2026-06-10', {
      closing: [
        [s.p1, 4],
        [s.p2, 6],
      ],
    });
    await rawSale(db, {
      shiftId,
      baId: s.ba.id,
      outletId: s.outlet.id,
      date: '2026-06-10',
      at: at('2026-06-10', '12:00'),
      clientTime: at('2026-06-10', '11:40'),
      items: [[s.p1, 1]],
    });
    await recomputeShift(db, shiftId, NOW);
    expect(await kinds(shiftId)).toEqual([]);
    await rawSale(db, {
      shiftId,
      baId: s.ba.id,
      outletId: s.outlet.id,
      date: '2026-06-10',
      at: at('2026-06-10', '15:00'),
      clientTime: at('2026-06-10', '14:00'),
      items: [[s.p1, 1]],
    });
    await recomputeShift(db, shiftId, NOW);
    expect(await kinds(shiftId)).toEqual(['SINKRON_TERTUNDA']);
    expect((await flagsFor(shiftId))[0]?.detail).toMatchObject({ count: 1, maxMinutes: 60 });
  });

  it('a day opened and not closed by the end of the next day is flagged', async () => {
    const s = await setup();
    const shiftId = await day(s, '2026-06-07', { status: 'OPEN', closing: [] });
    await recomputeShift(db, shiftId, at('2026-06-08', '23:00'));
    expect(await kinds(shiftId)).toEqual([]);
    await recomputeShift(db, shiftId, at('2026-06-09', '00:30'));
    expect(await kinds(shiftId)).toEqual(['HARI_TIDAK_DITUTUP']);
  });
});

describe('keeping the flags tidy', () => {
  it('recomputing any number of times gives one flag per finding', async () => {
    const s = await setup();
    const shiftId = await day(s, '2026-06-10', {
      closing: [
        [s.p1, 9],
        [s.p2, 6],
      ],
    });
    for (let i = 0; i < 3; i++) await recomputeShift(db, shiftId, NOW);
    expect(await flagsFor(shiftId)).toHaveLength(1);
  });

  it('a flag somebody looked at keeps its status and text; an unseen one is updated', async () => {
    const s = await setup();
    const manager = await makeUser(db, { role: 'MANAGER' });
    const shiftId = await day(s, '2026-06-10', {
      closing: [
        [s.p1, 4],
        [s.p2, 6],
      ],
    });
    const sell = (qty: number, clock: string) =>
      rawSale(db, {
        shiftId,
        baId: s.ba.id,
        outletId: s.outlet.id,
        date: '2026-06-10',
        at: at('2026-06-10', clock),
        items: [[s.p1, qty]],
      });
    await sell(5, '12:00');
    await recomputeShift(db, shiftId, NOW);
    const [flag] = await flagsFor(shiftId);
    expect(flag?.detail).toEqual({ products: [{ productId: s.p1, claimed: 5, drop: 2 }] });

    // not looked at yet: the text follows the data
    await sell(1, '13:00');
    await recomputeShift(db, shiftId, NOW);
    expect(
      detailOf<{ products: Array<{ claimed: number }> }>((await flagsFor(shiftId))[0]).products[0]
        ?.claimed,
    ).toBe(6);

    await markAnomaly(db, context(manager.id), flag?.id as string, 'DILIHAT', NOW);
    await sell(1, '14:00');
    await recomputeShift(db, shiftId, NOW);
    const [after] = await flagsFor(shiftId);
    expect(after).toMatchObject({ status: 'DILIHAT', seenBy: manager.id });
    expect(detailOf<{ products: Array<{ claimed: number }> }>(after).products[0]?.claimed).toBe(6); // stays as it was seen
    const audit = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.entityId, flag?.id as string));
    expect(audit[0]).toMatchObject({ action: 'anomaly.marked', actorUserId: manager.id });
  });

  it('a finding that disappears (a sale is voided) resolves itself and says so', async () => {
    const s = await setup();
    const counts = await allCounts(db, 6);
    const actor = actorOf(s.ba);
    const date = '2026-06-11';
    const open = await openShift(
      db,
      context(s.ba.id),
      actor,
      { clientUuid: crypto.randomUUID(), outletId: s.outlet.id, counts },
      at(date, '09:00'),
    );
    const [first] = await activeProductIds(db);
    const sale = await createSale(
      db,
      context(s.ba.id),
      actor,
      { clientUuid: crypto.randomUUID(), items: [{ productId: first as string, qty: 5 }] },
      at(date, '12:00'),
    );
    await closeShift(
      db,
      context(s.ba.id),
      actor,
      {
        shiftId: open.id,
        counts: counts.map((c) => ({ ...c, qty: c.productId === first ? 5 : c.qty })),
      },
      at(date, '21:00'),
    );
    expect(await kinds(open.id)).toEqual(['KLAIM_MELEBIHI_SELISIH']); // claimed 5, dropped 1
    await voidSale(db, context(s.ba.id), actor, sale.id, 'salah input', at(date, '21:30'));
    const [flag] = await flagsFor(open.id);
    expect(flag).toMatchObject({
      status: 'ABAIKAN',
      detail: expect.objectContaining({ autoResolved: true }),
    });
  });

  it('selling at night raises the flag by itself, without waiting for the job', async () => {
    const s = await setup();
    const counts = await allCounts(db, 6);
    const actor = actorOf(s.ba);
    const date = '2026-06-12';
    const open = await openShift(
      db,
      context(s.ba.id),
      actor,
      { clientUuid: crypto.randomUUID(), outletId: s.outlet.id, counts },
      at(date, '07:00'),
    );
    const [first] = await activeProductIds(db);
    await createSale(
      db,
      context(s.ba.id),
      actor,
      { clientUuid: crypto.randomUUID(), items: [{ productId: first as string, qty: 1 }] },
      at(date, '07:05'),
    );
    expect(await kinds(open.id)).toEqual(['DI_LUAR_JAM']);
  });

  it('the job covers the last days and is safe to repeat', async () => {
    const s = await setup();
    const shiftId = await day(s, '2026-06-09', {
      closing: [
        [s.p1, 9],
        [s.p2, 6],
      ],
    });
    const first = await runAnomalyJob(db, NOW);
    expect(first.shifts).toBeGreaterThan(0);
    const count = (await flagsFor(shiftId)).length;
    await runAnomalyJob(db, NOW);
    expect((await flagsFor(shiftId)).length).toBe(count);
    const wide = await recomputeRange(
      db,
      '2026-06-01' as BusinessDate,
      '2026-06-30' as BusinessDate,
      NOW,
    );
    expect(wide.shifts).toBeGreaterThanOrEqual(1);
  });
});

describe('a DA far above the others', () => {
  it('is flagged for the month, and only on the high side', async () => {
    const region = await createRegion(db);
    const outlets = [
      await createOutlet(db, region.id),
      await createOutlet(db, region.id),
      await createOutlet(db, region.id),
    ];
    const [p] = (await createProducts(db, 1)) as [string];
    const bas = [];
    for (let i = 0; i < 7; i++) bas.push(await createBa(db, region.id));
    // six DA sell 10 to 12 a day, the seventh sells 40
    for (const [i, ba] of bas.entries()) {
      for (const d of ['2026-07-02', '2026-07-03', '2026-07-06', '2026-07-07']) {
        const outletId = (outlets[i % 3] as { id: string }).id;
        // an outlet may have one DA a day, so each DA gets their own outlet on their own days
        const own = await createOutlet(db, region.id);
        void outletId;
        const shiftId = await rawShift(db, { baId: ba.id, outletId: own.id, date: d });
        await rawSale(db, {
          shiftId,
          baId: ba.id,
          outletId: own.id,
          date: d,
          at: at(d, '12:00'),
          items: [[p, i === 6 ? 40 : 10 + (i % 3)]],
        });
      }
    }
    const found = await recomputeOutliers(db, '2026-07' as YearMonth, NOW);
    expect(found).toBe(1);
    const [flag] = await db
      .select()
      .from(anomalyFlags)
      .where(eq(anomalyFlags.dedupeKey, `BA_OUTLIER:${(bas[6] as { id: string }).id}:2026-07`));
    expect(flag).toMatchObject({
      kind: 'BA_OUTLIER',
      baId: (bas[6] as { id: string }).id,
      businessDate: '2026-07-31',
      status: 'BARU',
    });
    expect(detailOf<{ unitsPerDay: number }>(flag).unitsPerDay).toBe(40);
    const low = await db
      .select()
      .from(anomalyFlags)
      .where(
        and(
          eq(anomalyFlags.kind, 'BA_OUTLIER'),
          eq(anomalyFlags.baId, (bas[0] as { id: string }).id),
        ),
      );
    expect(low).toEqual([]);
  });
});

describe('reading and marking', () => {
  it('lists with filters, summarizes the new ones, and lets Manager and SPV mark them; a DA cannot', async () => {
    const s = await setup();
    const shiftId = await day(s, '2026-06-10', {
      closing: [
        [s.p1, 9],
        [s.p2, 6],
      ],
    });
    await recomputeShift(db, shiftId, NOW);
    const manager = await makeUser(db, { role: 'MANAGER' });
    const spv = await makeUser(db, { role: 'SPV' });
    const [flag] = await flagsFor(shiftId);

    const list = await listAnomalies(db, { status: 'BARU', baId: s.ba.id, limit: 20 });
    expect(list.items.map((i) => i.id)).toEqual([flag?.id]);
    expect(list.items[0]).toMatchObject({
      baName: s.ba.username ? expect.any(String) : '',
      outletName: s.outlet.name,
      kind: 'STOK_BERTAMBAH',
    });
    expect((await anomalySummary(db)).newCount).toBeGreaterThanOrEqual(1);

    const baCookie = await sessionCookie(db, s.ba);
    expect(
      (
        await call('PATCH', '/anomalies/{id}', {
          cookie: baCookie,
          params: { id: flag?.id as string },
          body: { status: 'ABAIKAN' },
        })
      ).status,
    ).toBe(403);
    const done = await call('PATCH', '/anomalies/{id}', {
      cookie: await sessionCookie(db, spv),
      params: { id: flag?.id as string },
      body: { status: 'ABAIKAN' },
    });
    expect(done.status).toBe(200);
    expect((await listAnomalies(db, { status: 'BARU', baId: s.ba.id, limit: 20 })).items).toEqual(
      [],
    );
    const ignored = await call('GET', '/anomalies', {
      cookie: await sessionCookie(db, manager),
      query: { status: 'ABAIKAN', baId: s.ba.id },
    });
    expect(ignored.body.items[0]).toMatchObject({
      id: flag?.id,
      status: 'ABAIKAN',
      seenByName: expect.any(String),
    });
    expect(
      (
        await call('PATCH', '/anomalies/{id}', {
          cookie: await sessionCookie(db, manager),
          params: { id: crypto.randomUUID() },
          body: { status: 'DILIHAT' },
        })
      ).status,
    ).toBe(404);
  });
});
