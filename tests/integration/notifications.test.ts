import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { businessDateOf } from '../../src/domain/dates';
import { ANOMALY_KINDS } from '../../src/domain/enums';
import { DEFAULT_SCORECARD_FIELDS } from '../../src/domain/scorecard';
import { newId } from '../../src/server/db/ids';
import {
  anomalyFlags,
  notificationPrefs,
  pushSubscriptions,
  scorecards,
} from '../../src/server/db/schema';
import {
  deliver,
  type PushPayload,
  type PushTarget,
  runNotificationJob,
  type Sender,
} from '../../src/server/services/notifications';
import { call, configureApi, makeUser, sessionCookie } from './api-helpers';
import { createBa, createOutlet, createRegion, rawShift } from './fixtures';
import { openConnections } from './helpers';

const { appDb: db } = openConnections();
beforeAll(configureApi);

/** Today in Jakarta at hh:mm, as the instant the job would see. */
function todayAt(hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  const today = businessDateOf(new Date());
  const [y, mo, d] = today.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, mo - 1, d, h - 7, m));
}

async function subscribeRow(userId: string) {
  const endpoint = `https://push.example.test/${newId()}`;
  await db.insert(pushSubscriptions).values({
    id: newId(),
    userId,
    endpoint,
    p256dh: 'p'.repeat(40),
    auth: 'a'.repeat(16),
  });
  return endpoint;
}

function recorder() {
  const calls: Array<{ endpoint: string; payload: PushPayload }> = [];
  const send: Sender = vi.fn(async (target: PushTarget, payload: PushPayload) => {
    calls.push({ endpoint: target.endpoint, payload });
  });
  return { calls, send };
}

const to = (calls: ReturnType<typeof recorder>['calls'], endpoint: string, title?: string) =>
  calls.filter((c) => c.endpoint === endpoint && (!title || c.payload.title === title));

async function world(options: { dummy?: boolean } = {}) {
  const region = await createRegion(db);
  const outlet = await createOutlet(db, region.id);
  const ba = await createBa(db, region.id, { isDummy: options.dummy ?? false });
  const baEndpoint = await subscribeRow(ba.id);
  const spv = await makeUser(db, { role: 'SPV', isDummy: options.dummy ?? false });
  const spvEndpoint = await subscribeRow(spv.id);
  return { region, outlet, ba, baEndpoint, spv, spvEndpoint };
}

describe('the reminder to start work', () => {
  it('goes to a DA who has not opened the day, once, ten minutes before the shift', async () => {
    const w = await world();
    const { calls, send } = recorder();
    await runNotificationJob(db, todayAt('07:40'), send, { baIds: [w.ba.id] });
    expect(to(calls, w.baEndpoint)).toHaveLength(0);

    await runNotificationJob(db, todayAt('07:52'), send, { baIds: [w.ba.id] });
    const sent = to(calls, w.baEndpoint, 'Sebentar lagi mulai kerja');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.payload.url).toBe('/ba/mulai');
    expect(sent[0]?.payload.body).toContain('08.00');

    // the next minute asks nothing more
    await runNotificationJob(db, todayAt('07:53'), send, { baIds: [w.ba.id] });
    expect(to(calls, w.baEndpoint, 'Sebentar lagi mulai kerja')).toHaveLength(1);
  });

  it('is not sent to a DA who already opened the day', async () => {
    const w = await world();
    await rawShift(db, {
      baId: w.ba.id,
      outletId: w.outlet.id,
      date: businessDateOf(new Date()),
      status: 'OPEN',
    });
    const { calls, send } = recorder();
    await runNotificationJob(db, todayAt('07:52'), send, { baIds: [w.ba.id] });
    expect(to(calls, w.baEndpoint)).toHaveLength(0);
  });

  it('respects the switch of the person', async () => {
    const w = await world();
    await db
      .insert(notificationPrefs)
      .values({ userId: w.ba.id, disabledKinds: ['SHIFT_REMINDER'] });
    const { calls, send } = recorder();
    await runNotificationJob(db, todayAt('07:52'), send, { baIds: [w.ba.id] });
    expect(to(calls, w.baEndpoint)).toHaveLength(0);
  });
});

describe('the reminder to close the day', () => {
  it('goes to a DA whose day is still open when the shift ends', async () => {
    const w = await world();
    await rawShift(db, {
      baId: w.ba.id,
      outletId: w.outlet.id,
      date: businessDateOf(new Date()),
      status: 'OPEN',
    });
    const { calls, send } = recorder();
    await runNotificationJob(db, todayAt('16:30'), send, { baIds: [w.ba.id] });
    expect(to(calls, w.baEndpoint)).toHaveLength(0);
    await runNotificationJob(db, todayAt('17:05'), send, { baIds: [w.ba.id] });
    expect(to(calls, w.baEndpoint, 'Jangan lupa tutup hari')).toHaveLength(1);
  });
});

describe('a DA who has not started', () => {
  it('is reported to the supervisors, once, and only about real data to real accounts', async () => {
    const real = await world();
    const demo = await world({ dummy: true });
    const { calls, send } = recorder();
    await runNotificationJob(db, todayAt('08:40'), send, { baIds: [real.ba.id, demo.ba.id] });

    const realCalls = to(calls, real.spvEndpoint, 'DA belum mulai kerja');
    expect(realCalls).toHaveLength(1);
    expect(realCalls[0]?.payload.body).toContain(real.ba.username);
    expect(realCalls[0]?.payload.body).not.toContain(demo.ba.username);

    const demoCalls = to(calls, demo.spvEndpoint, 'DA belum mulai kerja');
    // demo accounts hear about demo data, and also about real data (they are accounts of the same server)
    expect(demoCalls.some((c) => c.payload.body.includes(demo.ba.username))).toBe(true);
    expect(demoCalls).toHaveLength(2);

    await runNotificationJob(db, todayAt('08:41'), send, { baIds: [real.ba.id, demo.ba.id] });
    expect(to(calls, real.spvEndpoint, 'DA belum mulai kerja')).toHaveLength(1);
  });
});

describe('findings and low scorecards', () => {
  it('announces a new finding to staff once and skips someone who switched it off', async () => {
    const w = await world();
    const quiet = await makeUser(db, { role: 'MANAGER' });
    const quietEndpoint = await subscribeRow(quiet.id);
    await db.insert(notificationPrefs).values({ userId: quiet.id, disabledKinds: ['ATTENTION'] });
    await db.insert(anomalyFlags).values({
      id: newId(),
      kind: ANOMALY_KINDS[0],
      baId: w.ba.id,
      businessDate: businessDateOf(new Date()),
      dedupeKey: `notify-test:${newId()}`,
    });
    const { calls, send } = recorder();
    const first = await runNotificationJob(db, new Date(), send, { baIds: [] });
    expect(first.attention).toBeGreaterThanOrEqual(1);
    expect(to(calls, w.spvEndpoint, 'Perlu dilihat')).toHaveLength(1);
    expect(to(calls, quietEndpoint, 'Perlu dilihat')).toHaveLength(0);
    expect(to(calls, w.spvEndpoint, 'Perlu dilihat')[0]?.payload.url).toBe('/dasbor/perhatian');

    const second = await runNotificationJob(db, new Date(), send, { baIds: [] });
    expect(second.attention).toBe(0);
    expect(to(calls, w.spvEndpoint, 'Perlu dilihat')).toHaveLength(1);
  });

  it('announces a scorecard under half yes, and not a good one', async () => {
    const w = await world();
    const add = (yes: number) =>
      db.insert(scorecards).values({
        id: newId(),
        clientUuid: crypto.randomUUID(),
        outletId: w.outlet.id,
        businessDate: businessDateOf(new Date()),
        visitedBy: w.spv.id,
        answers: {},
        fieldsSnapshot: DEFAULT_SCORECARD_FIELDS,
        yesCount: yes,
        yesTotal: 6,
        capturedAt: new Date(),
      });
    await add(2);
    await add(5);
    const { calls, send } = recorder();
    await runNotificationJob(db, new Date(), send, { baIds: [] });
    const low = to(calls, w.spvEndpoint, 'Scorecard rendah');
    expect(low.length).toBeGreaterThanOrEqual(1);
    expect(low.some((c) => c.payload.body.includes('33 persen'))).toBe(true);
    expect(low.some((c) => c.payload.body.includes('83 persen'))).toBe(false);
  });
});

describe('devices the browser has given up', () => {
  it('are removed when the push service says gone, and kept after one other failure', async () => {
    const w = await world();
    const gone: Sender = async () => {
      throw Object.assign(new Error('gone'), { statusCode: 410 });
    };
    const busy: Sender = async () => {
      throw Object.assign(new Error('busy'), { statusCode: 503 });
    };
    const payload = { title: 't', body: 'b', url: '/', tag: 't' };

    expect(await deliver(db, busy, [w.ba.id], 'TEST', payload, new Date())).toBe(0);
    const [kept] = await db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, w.baEndpoint));
    expect(kept?.failures).toBe(1);

    expect(await deliver(db, gone, [w.ba.id], 'TEST', payload, new Date())).toBe(0);
    const left = await db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, w.baEndpoint));
    expect(left).toHaveLength(0);
  });
});

describe('the settings API', () => {
  it('lists the kinds of the role, saves the switches and moves a device between people', async () => {
    const w = await world();
    const baCookie = await sessionCookie(db, w.ba);
    const cfg = await call('GET', '/notifications', { cookie: baCookie });
    expect(cfg.status).toBe(200);
    expect(cfg.body.configured).toBe(true);
    expect(cfg.body.publicKey).toBeTruthy();
    expect(cfg.body.kinds.map((k: { kind: string }) => k.kind)).toEqual([
      'SHIFT_REMINDER',
      'CLOSE_REMINDER',
    ]);
    expect(cfg.body.devices).toBe(1);

    const saved = await call('PUT', '/notifications/preferences', {
      cookie: baCookie,
      body: { disabledKinds: ['CLOSE_REMINDER', 'ATTENTION'] },
    });
    expect(saved.status).toBe(200);
    // ATTENTION is not a DA kind: ignored, not stored
    expect(saved.body.kinds).toEqual([
      { kind: 'SHIFT_REMINDER', enabled: true },
      { kind: 'CLOSE_REMINDER', enabled: false },
    ]);
    expect(
      (
        await call('PUT', '/notifications/preferences', {
          cookie: baCookie,
          body: { disabledKinds: ['NOPE'] },
        })
      ).status,
    ).toBe(400);

    const spvCookie = await sessionCookie(db, w.spv);
    const body = {
      endpoint: w.baEndpoint,
      keys: { p256dh: 'q'.repeat(40), auth: 'b'.repeat(16) },
    };
    const moved = await call('POST', '/notifications/subscriptions', { cookie: spvCookie, body });
    expect(moved.status).toBe(201);
    const rows = await db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, w.baEndpoint));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.userId).toBe(w.spv.id);

    // a person can forget only their own device
    const refused = await call('DELETE', '/notifications/subscriptions', {
      cookie: baCookie,
      query: { endpoint: w.baEndpoint },
    });
    expect(refused.status).toBe(200);
    expect(
      await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.endpoint, w.baEndpoint)),
    ).toHaveLength(1);
    const removed = await call('DELETE', '/notifications/subscriptions', {
      cookie: spvCookie,
      query: { endpoint: w.baEndpoint },
    });
    expect(removed.status).toBe(200);
    expect(
      await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.endpoint, w.baEndpoint)),
    ).toHaveLength(0);
  });

  it('refuses an address that is not https and a caller who is not signed in', async () => {
    const w = await world();
    const bad = await call('POST', '/notifications/subscriptions', {
      cookie: await sessionCookie(db, w.ba),
      body: { endpoint: 'http://x.test/a', keys: { p256dh: 'q'.repeat(40), auth: 'b'.repeat(16) } },
    });
    expect(bad.status).toBe(400);
    expect((await call('GET', '/notifications')).status).toBe(401);
  });

  it('says so when a test is asked and no device is subscribed', async () => {
    const region = await createRegion(db);
    const ba = await createBa(db, region.id);
    const res = await call('POST', '/notifications/test', { cookie: await sessionCookie(db, ba) });
    expect(res.status).toBe(200);
    expect(res.body.sent).toBe(0);
  });
});
