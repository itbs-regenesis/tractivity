import { beforeAll, describe, expect, it } from 'vitest';
import { HISTORY_TRAFFIC_NOTE_PREFIX } from '../../src/domain/field';
import { newId } from '../../src/server/db/ids';
import { trafficReports } from '../../src/server/db/schema';
import { trafficTable } from '../../src/server/services/exports-data';
import { saveTraffic } from '../../src/server/services/field';
import { getInsights } from '../../src/server/services/insights';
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
import { openConnections } from './helpers';

/**
 * Revision 8, R8: the aisle count ("Berapa orang yang masuk ke lorong derma skincare", column
 * `browsing`). The history imported from the old form has 0 there because the form never asked
 * it. That 0 must read "tidak tersedia", never a real zero, in every figure and every export.
 */
const { appDb: db } = openConnections();
beforeAll(configureApi);

async function world() {
  const region = await createRegion(db);
  const outlet = await createOutlet(db, region.id);
  const ba = await createBa(db, region.id);
  const manager = await makeUser(db, { role: 'MANAGER' });
  await createProducts(db, 2);
  return { region, outlet, ba, manager };
}

/** A history day exactly as the importer writes it: browsing 0 and the history note. */
async function historyDay(w: Awaited<ReturnType<typeof world>>, date: string, visitors: number) {
  const shiftId = await rawShift(db, { baId: w.ba.id, outletId: w.outlet.id, date });
  await db.insert(trafficReports).values({
    id: newId(),
    clientUuid: crypto.randomUUID(),
    shiftId,
    revision: 1,
    baId: w.ba.id,
    outletId: w.outlet.id,
    businessDate: date,
    visitors,
    approached: Math.round(visitors / 2),
    browsing: 0,
    storeUriageTransactions: null,
    note: `${HISTORY_TRAFFIC_NOTE_PREFIX}, transaksi dilaporkan DA 3`,
    capturedAt: new Date(`${date}T08:00:00Z`),
    recordedAt: new Date(`${date}T08:00:00Z`),
    recordedBy: w.manager.id,
  });
  return shiftId;
}

const list = async (w: Awaited<ReturnType<typeof world>>) =>
  call('GET', '/traffic', {
    cookie: await sessionCookie(db, w.manager),
    query: { from: '2020-01-01', to: '2099-12-31', outletId: w.outlet.id },
  });

describe('an imported day has no aisle count', () => {
  it('shows null on the day and in the funnel, not 0, and says how many days lack it', async () => {
    const w = await world();
    await historyDay(w, '2026-11-10', 100);
    await historyDay(w, '2026-11-11', 80);
    const res = await list(w);
    expect(res.status).toBe(200);
    expect(
      res.body.days.every((d: { current: { browsing: unknown } }) => d.current.browsing === null),
    ).toBe(true);
    expect(res.body.funnel).toMatchObject({
      visitors: 180,
      browsing: null,
      browsingRate: null,
      daysReported: 2,
      daysBrowsingNotAvailable: 2,
    });
  });

  it('keeps imported days out of the percentage of real days (like with like)', async () => {
    const w = await world();
    await historyDay(w, '2026-11-10', 100);
    // a real day recorded in the app: 40 visitors, 10 entered the aisle
    await open(db, w.ba, w.outlet.id);
    await saveTraffic(
      db,
      context(w.ba.id),
      actorOf(w.ba),
      { clientUuid: crypto.randomUUID(), visitors: 40, approached: 25, browsing: 10 },
      new Date(),
    );
    const res = await list(w);
    expect(res.body.funnel).toMatchObject({
      visitors: 140,
      browsing: 10,
      // 10 of the 40 visitors of the day that has the figure, not 10 of 140
      browsingRate: 25,
      daysReported: 2,
      daysBrowsingNotAvailable: 1,
    });
  });

  it('a real zero stays a zero', async () => {
    const w = await world();
    await open(db, w.ba, w.outlet.id);
    await saveTraffic(
      db,
      context(w.ba.id),
      actorOf(w.ba),
      { clientUuid: crypto.randomUUID(), visitors: 40, approached: 25, browsing: 0 },
      new Date(),
    );
    const res = await list(w);
    expect(res.body.days[0].current.browsing).toBe(0);
    expect(res.body.funnel).toMatchObject({
      browsing: 0,
      browsingRate: 0,
      daysBrowsingNotAvailable: 0,
    });
  });

  it('is "tidak tersedia" in the export and null in the insights', async () => {
    const w = await world();
    await historyDay(w, '2026-11-12', 60);
    const table = await trafficTable(
      db,
      { from: '2026-11-12', to: '2026-11-12' },
      { outletId: w.outlet.id },
    );
    const column = table.headers.indexOf('Masuk lorong derma skincare');
    expect(column).toBeGreaterThan(-1);
    expect(table.rows[0]?.[column]).toBe('tidak tersedia');

    const insights = await getInsights(db, new Date('2026-11-23T05:00:00Z'), {
      regionId: w.region.id,
      months: 3,
    });
    expect(insights.traffic).toMatchObject({ visitors: 60, browsing: null, browsingPercent: null });
  });
});
