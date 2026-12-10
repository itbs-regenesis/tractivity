import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { BusinessDate } from '../../src/domain/dates';
import { createDb, type Db } from '../../src/server/db/client';
import { newId } from '../../src/server/db/ids';
import { products } from '../../src/server/db/schema';
import { overview, rankBas } from '../../src/server/services/analytics';
import { attainmentFor, createKpi, createTargets } from '../../src/server/services/kpi';
import { makeUser } from './api-helpers';
import { context, createBa, createOutlet, createRegion, rawSale, rawShift } from './fixtures';
import { createScratchDatabase, type ScratchDatabase } from './scratch-migration';

/**
 * Revision 8, R14: the launch has history (1 to 22 November) and no KPI yet. The app must work with
 * no KPI definition, show the history in sales and overview, and a KPI that starts at the go live
 * date must not score the days before it. In a scratch database, so no other test's KPI is in it.
 */
const GO_LIVE = '2026-11-23';
const NOW = new Date('2026-11-25T05:00:00Z');
let scratch: ScratchDatabase;
let client: ReturnType<typeof postgres>;
let db: Db;

beforeAll(async () => {
  scratch = await createScratchDatabase('kpistart', '0010_revision_8_classification');
  // the app only ever runs on the newest schema (update.sh migrates before it starts)
  await scratch.migrateToLatest();
  client = postgres(scratch.url, { max: 3, onnotice: () => {} });
  db = createDb(client);
});
afterAll(async () => {
  await client.end({ timeout: 5 });
  await scratch.dispose();
});

const at = (date: string, time: string) => new Date(`${date}T${time}:00+07:00`);

async function world() {
  const region = await createRegion(db);
  const outlet = await createOutlet(db, region.id);
  const ba = await createBa(db, region.id);
  const manager = await makeUser(db, { role: 'MANAGER' });
  const productId = newId();
  await db.insert(products).values({
    id: productId,
    range: 'KPI',
    name: `KPI ${crypto.randomUUID().slice(0, 8)}`,
    guardianName: `KPI G ${crypto.randomUUID().slice(0, 8)}`,
    channel: 'RETAIL',
  });
  // 8 units of history on 10 November, 3 units live on 24 November
  for (const [date, qty] of [
    ['2026-11-10', 8],
    ['2026-11-24', 3],
  ] as const) {
    const shiftId = await rawShift(db, { baId: ba.id, outletId: outlet.id, date });
    await rawSale(db, {
      shiftId,
      baId: ba.id,
      outletId: outlet.id,
      date,
      at: at(date, '12:00'),
      items: [[productId, qty]],
    });
  }
  return { ba, manager, ctx: context(manager.id) };
}

const items = async (baId: string, period: 'DAILY' | 'WEEKLY' | 'MONTHLY', date: string) =>
  (await attainmentFor(db, { period, date: date as BusinessDate, baId }, NOW)).rows[0]?.group;

describe('no KPI defined yet', () => {
  it('has nothing to score, no error, and the history is in sales and overview', async () => {
    const w = await world();
    for (const [period, date] of [
      ['DAILY', '2026-11-24'],
      ['WEEKLY', '2026-11-10'],
      ['MONTHLY', '2026-11-10'],
    ] as const) {
      const group = await items(w.ba.id, period, date);
      expect(group?.items, period).toEqual([]);
      expect(group?.score, period).toBeNull();
    }
    // Penjualan and Ringkasan read the sales, whatever the KPI says
    const ranking = await rankBas(db, { from: '2026-11-01', to: '2026-11-30' });
    expect(ranking.find((r) => r.baId === w.ba.id)).toMatchObject({ units: 11, activeDays: 2 });
    const summary = await overview(db, { from: '2026-11-01', to: '2026-11-30' });
    expect(summary.units).toBe(11);
  });
});

describe('a KPI that starts at the go live date', () => {
  it('does not score the weeks and days before it, but scores the week of the go live (a Monday)', async () => {
    const w = await world();
    const kpi = await createKpi(
      db,
      w.ctx,
      { name: 'Unit mingguan', metric: 'unit_terjual', period: 'WEEKLY', validFrom: GO_LIVE },
      NOW,
    );
    await createTargets(
      db,
      w.ctx,
      {
        seriesId: kpi.seriesId,
        scope: 'ALL',
        baIds: [],
        outletIds: [],
        value: 10,
        weight: 1,
        capPct: 100,
        proportional: false,
      },
      NOW,
    );
    // the week of 9 to 15 November holds only history: it is not scored
    expect((await items(w.ba.id, 'WEEKLY', '2026-11-10'))?.items).toEqual([]);
    // the week of 23 to 29 November is scored from the live sales only (3 of 10)
    const live = (await items(w.ba.id, 'WEEKLY', '2026-11-24'))?.items[0];
    expect(live).toMatchObject({ actual: 3, baseTarget: 10 });
    expect(live?.pct).toBeCloseTo(30);
  });

  it('a monthly KPI from the go live date scores November with the history in it, so it starts on 1 December', async () => {
    const w = await world();
    const mid = await createKpi(
      db,
      w.ctx,
      {
        name: 'Unit bulanan tengah',
        metric: 'unit_terjual',
        period: 'MONTHLY',
        validFrom: GO_LIVE,
      },
      NOW,
    );
    await createTargets(
      db,
      w.ctx,
      {
        seriesId: mid.seriesId,
        scope: 'ALL',
        baIds: [],
        outletIds: [],
        value: 20,
        weight: 1,
        capPct: 100,
        proportional: false,
      },
      NOW,
    );
    // what the recommendation avoids: the whole month, history included (8 + 3 units), is measured
    const november = (await items(w.ba.id, 'MONTHLY', '2026-11-10'))?.items.find(
      (i) => i.kpiName === 'Unit bulanan tengah',
    );
    expect(november).toMatchObject({ actual: 11, baseTarget: 20 });

    const december = await createKpi(
      db,
      w.ctx,
      {
        name: 'Unit bulanan Desember',
        metric: 'unit_terjual',
        period: 'MONTHLY',
        validFrom: '2026-12-01',
      },
      NOW,
    );
    await createTargets(
      db,
      w.ctx,
      {
        seriesId: december.seriesId,
        scope: 'ALL',
        baIds: [],
        outletIds: [],
        value: 20,
        weight: 1,
        capPct: 100,
        proportional: false,
      },
      NOW,
    );
    // from 1 December: November never carries it
    const names =
      (await items(w.ba.id, 'MONTHLY', '2026-11-10'))?.items.map((i) => i.kpiName) ?? [];
    expect(names).not.toContain('Unit bulanan Desember');
  });
});
