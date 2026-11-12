import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_SCORECARD_FIELDS } from '../../src/domain/scorecard';
import { newId } from '../../src/server/db/ids';
import { scorecards } from '../../src/server/db/schema';
import { saveTraffic } from '../../src/server/services/field';
import { getInsights, monthWindow } from '../../src/server/services/insights';
import { call, configureApi, makeUser, sessionCookie } from './api-helpers';
import {
  actorOf,
  context,
  createBa,
  createOutlet,
  createProducts,
  createRegion,
  open,
} from './fixtures';
import { openConnections } from './helpers';

const { appDb: db } = openConnections();
beforeAll(configureApi);

describe('monthWindow', () => {
  it('ends with the month of now in Jakarta time and counts back', () => {
    // 2026-12-31 18:00 UTC is already January 2027 in Jakarta
    expect(monthWindow(new Date('2026-12-31T18:00:00Z'), 3)).toEqual([
      '2026-11',
      '2026-12',
      '2027-01',
    ]);
  });
});

async function card(outletId: string, visitedBy: string, yes: number, total: number, at: Date) {
  const fields = DEFAULT_SCORECARD_FIELDS;
  const answers: Record<string, string> = {};
  fields
    .filter((f) => f.kind === 'YESNO')
    .forEach((f, i) => {
      answers[f.key] = i < yes ? 'YA' : 'TIDAK';
    });
  await db.insert(scorecards).values({
    id: newId(),
    clientUuid: crypto.randomUUID(),
    outletId,
    businessDate: at.toISOString().slice(0, 10),
    visitedBy,
    answers,
    fieldsSnapshot: fields,
    yesCount: yes,
    yesTotal: total,
    capturedAt: at,
    recordedAt: at,
  });
}

describe('insights', () => {
  it('summarises scorecards, competitor tags and traffic for staff only', async () => {
    const region = await createRegion(db);
    const outletA = await createOutlet(db, region.id);
    const outletB = await createOutlet(db, region.id);
    const ba = await createBa(db, region.id);
    const spv = await makeUser(db, { role: 'SPV' });
    const now = new Date();
    const earlier = new Date(now.getTime() - 3 * 86_400_000);

    await card(outletA.id, spv.id, 3, 6, earlier);
    await card(outletA.id, spv.id, 5, 6, now);
    await card(outletB.id, spv.id, 6, 6, now);

    await createProducts(db, 2);
    await open(db, ba, outletA.id);
    await saveTraffic(
      db,
      context(ba.id),
      actorOf(ba),
      {
        clientUuid: crypto.randomUUID(),
        visitors: 40,
        approached: 10,
        browsing: 4,
        competitorTags: ['LRP:PROMO', 'ERHA:GWP'],
      },
      now,
    );

    const result = await getInsights(db, now, { regionId: region.id, months: 3 });
    const lastMonth = result.scorecard.byMonth[result.scorecard.byMonth.length - 1];
    expect(lastMonth?.cards).toBeGreaterThanOrEqual(3);
    expect(result.scorecard.byRegion.map((r) => r.regionId)).toEqual([region.id]);
    const a = result.scorecard.stores.find((s) => s.outletId === outletA.id);
    expect(a?.cards).toBe(2);
    expect(a?.latestPercent).toBeCloseTo(83.3, 1);
    expect(a?.delta).toBeGreaterThan(0);
    const b = result.scorecard.stores.find((s) => s.outletId === outletB.id);
    expect(b?.delta).toBeNull();
    expect(result.scorecard.questions[0]?.percent).not.toBeNull();
    expect(result.competitors.byBrand.map((r) => r.key).sort()).toEqual(['ERHA', 'LRP']);
    expect(result.traffic.visitors).toBe(40);
    expect(result.traffic.approachedPercent).toBe(25);
    expect(result.visits.stores).toBe(2);

    const cookie = await sessionCookie(db, spv);
    const ok = await call('GET', '/insights', { cookie, query: { months: '3' } });
    expect(ok.status).toBe(200);
    expect((await call('GET', '/insights', { cookie: await sessionCookie(db, ba) })).status).toBe(
      403,
    );
  });
});
