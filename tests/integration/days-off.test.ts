import { and, eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { addDays, businessDateOf } from '../../src/domain/dates';
import { newId } from '../../src/server/db/ids';
import {
  anomalyFlags,
  auditLog,
  nonWorkingDays,
  pushSubscriptions,
  shifts,
  users,
} from '../../src/server/db/schema';
import { listActivity } from '../../src/server/services/activity';
import { runAnomalyJob } from '../../src/server/services/anomalies';
import {
  attainmentFor,
  createKpi,
  createTargets,
  markNonWorking,
} from '../../src/server/services/kpi';
import {
  type PushPayload,
  type PushTarget,
  runNotificationJob,
  type Sender,
} from '../../src/server/services/notifications';
import { getToday } from '../../src/server/services/shifts';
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
 * Revision 8, R7: the holiday scheme. The principle: a day off means no obligation and no alert.
 * Each claim in docs/launch/SKEMA_HARI_LIBUR.md is proved here by a scenario.
 */
const { appDb: db } = openConnections();
beforeAll(configureApi);

const TODAY = businessDateOf(new Date());

function todayAt(hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  const [y, mo, d] = TODAY.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, mo - 1, d, h - 7, m));
}

function recorder() {
  const calls: Array<{ endpoint: string; payload: PushPayload }> = [];
  const send: Sender = vi.fn(async (target: PushTarget, payload: PushPayload) => {
    calls.push({ endpoint: target.endpoint, payload });
  });
  return { calls, send };
}

async function subscribe(userId: string) {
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

async function world() {
  const region = await createRegion(db);
  const outlet = await createOutlet(db, region.id);
  const ba = await createBa(db, region.id);
  const manager = await makeUser(db, { role: 'MANAGER' });
  const spv = await makeUser(db, { role: 'SPV' });
  const superadmin = await makeUser(db, { role: 'SUPERADMIN' });
  // opening a work day counts every active product, so there must be some
  await createProducts(db, 3);
  return { region, outlet, ba, manager, spv, superadmin, ctx: context(manager.id) };
}

const nameOf = async (id: string) =>
  (await db.select({ name: users.fullName }).from(users).where(eq(users.id, id)))[0]?.name;

const codeOf = async (run: () => Promise<unknown>) => {
  try {
    await run();
    return 'OK';
  } catch (e) {
    return (e as { code?: string }).code ?? 'ERROR';
  }
};

describe('a day off for a DA who does nothing', () => {
  it('gets no reminder, causes no "belum mulai" alert, no anomaly, and shows as Libur', async () => {
    const w = await world();
    const baEndpoint = await subscribe(w.ba.id);
    const spvEndpoint = await subscribe(w.spv.id);
    await markNonWorking(db, w.ctx, {
      baIds: [w.ba.id],
      from: TODAY,
      to: TODAY,
      reason: 'cuti tahunan',
    });

    const { calls, send } = recorder();
    // ten minutes before the shift, and long after it started: both would normally speak
    await runNotificationJob(db, todayAt('07:52'), send, { baIds: [w.ba.id] });
    await runNotificationJob(db, todayAt('08:40'), send, { baIds: [w.ba.id] });
    expect(calls.filter((c) => c.endpoint === baEndpoint)).toHaveLength(0);
    // the supervisor hears nothing about THIS DA (other findings of a shared test database are not the point)
    expect(
      calls.filter((c) => c.endpoint === spvEndpoint && c.payload.title === 'DA belum mulai kerja'),
    ).toHaveLength(0);

    // the same DA without a day off is reminded (the control for the test above)
    const other = await createBa(db, w.region.id);
    const otherEndpoint = await subscribe(other.id);
    const control = recorder();
    await runNotificationJob(db, todayAt('07:52'), control.send, { baIds: [other.id] });
    expect(control.calls.filter((c) => c.endpoint === otherEndpoint)).toHaveLength(1);

    // no anomaly: a flag needs a work day, and there is none
    await runAnomalyJob(db, new Date());
    const flags = await db.select().from(anomalyFlags).where(eq(anomalyFlags.baId, w.ba.id));
    expect(flags).toHaveLength(0);

    // her own screen says so
    const today = await getToday(db, actorOf(w.ba), new Date());
    expect(today.dayOff).toEqual({ reason: 'cuti tahunan' });
    expect(today.shift).toBeNull();

    // the activity page shows "Libur" for her, with no store
    const feed = await listActivity(db, new Date(), { limit: 200, kind: 'DAY_OFF' });
    const baName = await nameOf(w.ba.id);
    const item = feed.items.find((i) => i.actorName === baName);
    expect(item).toMatchObject({ kind: 'DAY_OFF', outletId: null });
    expect(item?.summary).toContain('cuti tahunan');
    expect(item?.summary).toContain('Tidak ada yang perlu diisi');
    // a filter by store says nothing about a day off
    const byStore = await listActivity(db, new Date(), { limit: 200, outletId: w.outlet.id });
    expect(byStore.items.find((i) => i.kind === 'DAY_OFF')).toBeUndefined();
    // a filter by region finds it in the region of the DA
    const byRegion = await listActivity(db, new Date(), { limit: 200, regionId: w.region.id });
    expect(byRegion.items.some((i) => i.kind === 'DAY_OFF')).toBe(true);
  });

  it('is shown to a DA without a day off as nothing special', async () => {
    const w = await world();
    const today = await getToday(db, actorOf(w.ba), new Date());
    expect(today.dayOff).toBeNull();
  });
});

describe('a DA who works on a day off', () => {
  it('may open the day, the work counts and no error blocks it', async () => {
    const w = await world();
    await markNonWorking(db, w.ctx, {
      baIds: [w.ba.id],
      from: TODAY,
      to: TODAY,
      reason: 'libur nasional',
    });
    const opened = await open(db, w.ba, w.outlet.id);
    expect(opened.status).toBe('OPEN');
    const today = await getToday(db, actorOf(w.ba), new Date());
    // her screen still knows it is a day off, and the shift is hers
    expect(today.dayOff).toEqual({ reason: 'libur nasional' });
    expect(today.shift?.status).toBe('OPEN');
  });

  it('no longer subtracts that day from the target, while a day without work still does', async () => {
    const w = await world();
    const NOW = new Date('2026-05-20T05:00:00Z');
    const kpi = await createKpi(
      db,
      w.ctx,
      {
        name: `Libur ${newId().slice(0, 6)}`,
        metric: 'unit_terjual',
        period: 'MONTHLY',
        validFrom: '2026-01-01',
      },
      NOW,
    );
    await createTargets(
      db,
      w.ctx,
      {
        seriesId: kpi.seriesId,
        scope: 'BA',
        baIds: [w.ba.id],
        outletIds: [],
        value: 31,
        weight: 1,
        capPct: 100,
        proportional: true,
      },
      NOW,
    );
    const target = async () =>
      (
        await attainmentFor(
          db,
          { period: 'MONTHLY', date: '2026-05-10' as never, baId: w.ba.id },
          NOW,
        )
      ).rows[0]?.group.items[0];

    // a normal work day first, so the DA is part of the figures
    await rawShift(db, { baId: w.ba.id, outletId: w.outlet.id, date: '2026-05-04' });
    expect((await target())?.target).toBe(31);
    await markNonWorking(
      db,
      w.ctx,
      { baIds: [w.ba.id], from: '2026-05-20', to: '2026-05-26', reason: 'cuti tahunan' },
      { now: NOW },
    );
    expect((await target())?.target).toBeCloseTo(24); // 7 days off, nothing worked
    expect((await target())?.nonWorkingDays).toBe(7);

    // she worked on the 22nd anyway: that day is a work day again
    await rawShift(db, { baId: w.ba.id, outletId: w.outlet.id, date: '2026-05-22' });
    expect((await target())?.target).toBeCloseTo(25);
    expect((await target())?.nonWorkingDays).toBe(6);
  });
});

describe('creating days off', () => {
  it('after the DA already opened the day: allowed, and the answer says the day is overridden', async () => {
    const w = await world();
    await open(db, w.ba, w.outlet.id);
    const result = await markNonWorking(db, w.ctx, {
      baIds: [w.ba.id],
      from: TODAY,
      to: TODAY,
      reason: 'sakit',
    });
    expect(result).toMatchObject({ created: 1, overridden: 1, retroactive: false });
  });

  it('retroactively needs a real reason and is audited as retroactive', async () => {
    const w = await world();
    const yesterday = addDays(TODAY, -1);
    expect(
      await codeOf(() =>
        markNonWorking(db, w.ctx, {
          baIds: [w.ba.id],
          from: yesterday,
          to: yesterday,
          reason: 'ok',
        }),
      ),
    ).toBe('VALIDATION_FAILED');
    const done = await markNonWorking(db, w.ctx, {
      baIds: [w.ba.id],
      from: yesterday,
      to: yesterday,
      reason: 'lupa dicatat, sakit',
    });
    expect(done).toMatchObject({ created: 1, retroactive: true });
    const [entry] = await db
      .select()
      .from(auditLog)
      .where(
        and(eq(auditLog.action, 'non_working_day.marked'), eq(auditLog.actorUserId, w.manager.id)),
      );
    expect(entry?.after).toMatchObject({ retroactive: true });
    expect(entry?.reason).toBe('lupa dicatat, sakit');
  });

  it('twice for the same day or overlapping ranges creates each day once', async () => {
    const w = await world();
    const from = addDays(TODAY, 10);
    const first = await markNonWorking(db, w.ctx, {
      baIds: [w.ba.id],
      from,
      to: addDays(from, 4),
      reason: 'cuti panjang',
    });
    expect(first).toMatchObject({ created: 5, existing: 0 });
    const second = await markNonWorking(db, w.ctx, {
      baIds: [w.ba.id],
      from: addDays(from, 3),
      to: addDays(from, 6),
      reason: 'cuti panjang',
    });
    expect(second).toMatchObject({ created: 2, existing: 2 });
    const rows = await db.select().from(nonWorkingDays).where(eq(nonWorkingDays.baId, w.ba.id));
    expect(rows).toHaveLength(7);
  });

  it('marks a whole range of days, up to 120', async () => {
    const w = await world();
    const from = addDays(TODAY, 30);
    const done = await markNonWorking(db, w.ctx, {
      baIds: [w.ba.id],
      from,
      to: addDays(from, 13),
      reason: 'cuti dua minggu',
    });
    expect(done.created).toBe(14);
  });

  it('"Libur untuk semua DA" marks every active DA and nobody who is switched off', async () => {
    const w = await world();
    const inactive = await createBa(db, w.region.id);
    await db.update(users).set({ isActive: false }).where(eq(users.id, inactive.id));
    const date = addDays(TODAY, 400);
    const active = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(users)
      .where(and(eq(users.role, 'BA'), eq(users.isActive, true)));
    const done = await markNonWorking(db, w.ctx, {
      baIds: [],
      allDa: true,
      from: date,
      to: date,
      reason: 'libur nasional',
    });
    expect(done.created).toBe(active[0]?.n);
    const marked = await db
      .select()
      .from(nonWorkingDays)
      .where(eq(nonWorkingDays.businessDate, date));
    expect(marked.some((m) => m.baId === w.ba.id)).toBe(true);
    expect(marked.some((m) => m.baId === inactive.id)).toBe(false);
    // one audit entry for the whole action
    const entries = await db
      .select()
      .from(auditLog)
      .where(
        and(eq(auditLog.action, 'non_working_day.marked'), eq(auditLog.reason, 'libur nasional')),
      );
    expect(entries.some((e) => (e.after as { baIds: unknown }).baIds === 'all')).toBe(true);
  });

  it('refuses nobody, and an account that is not a DA', async () => {
    const w = await world();
    expect(
      await codeOf(() =>
        markNonWorking(db, w.ctx, { baIds: [], from: TODAY, to: TODAY, reason: 'tanpa orang' }),
      ),
    ).toBe('VALIDATION_FAILED');
    expect(
      await codeOf(() =>
        markNonWorking(db, w.ctx, {
          baIds: [w.spv.id],
          from: TODAY,
          to: TODAY,
          reason: 'bukan DA',
        }),
      ),
    ).toBe('VALIDATION_FAILED');
  });
});

describe('who may change days off', () => {
  it('is Manager and Superadmin; the SPV can read; the DA cannot', async () => {
    const w = await world();
    const date = addDays(TODAY, 800);
    const post = async (user: Parameters<typeof sessionCookie>[1]) =>
      (
        await call('POST', '/non-working', {
          cookie: await sessionCookie(db, user),
          body: { baIds: [w.ba.id], from: date, to: date, reason: 'uji izin' },
        })
      ).status;
    expect(await post(w.ba)).toBe(403);
    expect(await post(w.spv)).toBe(403);
    expect(await post(w.manager)).toBe(201);
    expect(await post(w.superadmin)).toBe(201); // already there: still a success
    const list = async (user: Parameters<typeof sessionCookie>[1]) =>
      (
        await call('GET', '/non-working', {
          cookie: await sessionCookie(db, user),
          query: { from: date, to: date },
        })
      ).status;
    expect(await list(w.spv)).toBe(200);
    expect(await list(w.ba)).toBe(403);
    // the API validates the body: no DA and no allDa is a 400
    const none = await call('POST', '/non-working', {
      cookie: await sessionCookie(db, w.manager),
      body: { baIds: [], from: date, to: date, reason: 'uji izin' },
    });
    expect(none.status).toBe(400);
  });
});

describe('days off written by the history import', () => {
  it('are the same rows, so every view above treats them alike', async () => {
    const w = await world();
    await db.insert(nonWorkingDays).values({
      id: newId(),
      baId: w.ba.id,
      businessDate: TODAY,
      reason: 'Libur (formulir Dermo Advisor)',
      createdBy: w.manager.id,
    });
    const today = await getToday(db, actorOf(w.ba), new Date());
    expect(today.dayOff?.reason).toContain('Libur');
    const feed = await listActivity(db, new Date(), { limit: 200, kind: 'DAY_OFF' });
    const baName = await nameOf(w.ba.id);
    expect(feed.items.some((i) => i.actorName === baName)).toBe(true);
    const shiftRows = await db.select().from(shifts).where(eq(shifts.baId, w.ba.id));
    expect(shiftRows).toHaveLength(0);
  });
});
