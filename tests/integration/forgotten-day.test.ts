import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { businessDateOf } from '../../src/domain/dates';
import { auditLog, shifts, stockCounts } from '../../src/server/db/schema';
import { runAnomalyJob } from '../../src/server/services/anomalies';
import { createSale } from '../../src/server/services/sales';
import {
  closeShift,
  getToday,
  openShift,
  suggestOpening,
  updateCounts,
} from '../../src/server/services/shifts';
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
  open,
} from './fixtures';
import { openConnections } from './helpers';

const { appDb: db } = openConnections();
beforeAll(configureApi);

const DAY = 86_400_000;
const addDays = (date: Date, n: number) => new Date(date.getTime() + n * DAY);

async function world() {
  const region = await createRegion(db);
  const o1 = await createOutlet(db, region.id);
  const o2 = await createOutlet(db, region.id);
  const ba = await createBa(db, region.id);
  const manager = await makeUser(db, { role: 'MANAGER' });
  const spv = await makeUser(db, { role: 'SPV' });
  await createProducts(db, 3);
  return { region, o1, o2, ba, manager, spv };
}

describe('a BA who forgot to close yesterday', () => {
  it('can open a new day; the old one stays open and is shown, and flagged', async () => {
    const w = await world();
    const now = new Date();
    const yesterday = addDays(now, -1);
    const dayBefore = businessDateOf(yesterday);

    // yesterday: opened, sold, never closed
    const old = await open(db, w.ba, w.o1.id, { now: yesterday });
    await createSale(
      db,
      context(w.ba.id),
      actorOf(w.ba),
      {
        clientUuid: crypto.randomUUID(),
        items: [{ productId: (await activeProductIds(db))[0] as string, qty: 2 }],
      },
      yesterday,
    );

    // today the BA is told there is an unclosed day, and may still open a new one
    const before = await getToday(db, actorOf(w.ba), now);
    expect(before.shift).toBeNull();
    expect(before.staleShift?.id).toBe(old.id);
    expect(before.staleShift?.businessDate).toBe(dayBefore);

    const fresh = await open(db, w.ba, w.o1.id, { now });
    expect(fresh.status).toBe('OPEN');
    expect(fresh.id).not.toBe(old.id);

    // the old day is still open, and nothing about it changed
    const [oldRow] = await db.select().from(shifts).where(eq(shifts.id, old.id));
    expect(oldRow?.status).toBe('OPEN');
    const after = await getToday(db, actorOf(w.ba), now);
    expect(after.shift?.id).toBe(fresh.id);
    expect(after.staleShift?.id).toBe(old.id);
  });

  it('the starting count is prefilled from the last day that was really closed', async () => {
    const w = await world();
    const now = new Date();
    // two days ago: closed with 4 of everything
    const longAgo = addDays(now, -3);
    const closed = await open(db, w.ba, w.o1.id, { now: longAgo, qty: 9 });
    await closeShift(
      db,
      context(w.ba.id),
      actorOf(w.ba),
      { shiftId: closed.id, counts: await allCounts(db, 4) },
      addDays(longAgo, 0.4),
    );
    // yesterday: opened, never closed (its starting count of 7 must not be offered)
    await open(db, w.ba, w.o1.id, { now: addDays(now, -1), qty: 7 });

    const suggestion = await suggestOpening(db, w.o1.id);
    expect(suggestion.source).toBe('LAST_CLOSING');
    expect(suggestion.counts.length).toBeGreaterThan(0);
    expect(suggestion.counts.every((c) => c.qty === 4)).toBe(true);
  });

  it('is flagged as "hari kerja tidak ditutup" once the next day is over', async () => {
    const w = await world();
    const now = new Date();
    const twoDaysAgo = addDays(now, -3);
    const old = await open(db, w.ba, w.o1.id, { now: twoDaysAgo });
    await runAnomalyJob(db, now);
    const flags = await call('GET', '/anomalies', {
      cookie: await sessionCookie(db, w.manager),
      query: { kind: 'HARI_TIDAK_DITUTUP', baId: w.ba.id },
    });
    expect(flags.status).toBe(200);
    expect(flags.body.items).toHaveLength(1);
    expect(flags.body.items[0].businessDate).toBe(old.businessDate);
  });
});

describe('a Manager closes a day on behalf of the BA', () => {
  const closeFor = (cookie: string, id: string, body: unknown) =>
    call('POST', '/shifts/{id}/close', { cookie, params: { id }, body });

  it('needs a reason, leaves the sales alone, writes the audit and has no closing count', async () => {
    const w = await world();
    const old = await open(db, w.ba, w.o1.id, { now: addDays(new Date(), -2) });
    const manager = await sessionCookie(db, w.manager);

    const noReason = await closeFor(manager, old.id, {});
    expect(noReason.status).toBe(400);
    const shortReason = await closeFor(manager, old.id, { reason: 'x' });
    expect(shortReason.status).toBe(400);
    expect((await db.select().from(shifts).where(eq(shifts.id, old.id)))[0]?.status).toBe('OPEN');

    const closed = await closeFor(manager, old.id, {
      reason: 'BA lupa menutup, dikonfirmasi lewat WhatsApp',
    });
    expect(closed.status).toBe(200);
    expect(closed.body.status).toBe('CLOSED');
    expect(closed.body.closedAt).toBeTruthy();

    const counts = await db
      .select()
      .from(stockCounts)
      .where(and(eq(stockCounts.shiftId, old.id), eq(stockCounts.kind, 'TUTUP')));
    expect(counts).toHaveLength(0);

    const [entry] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entityId, old.id), eq(auditLog.action, 'shift.closed_by_manager')));
    expect(entry?.reason).toBe('BA lupa menutup, dikonfirmasi lewat WhatsApp');
    expect(entry?.actorUserId).toBe(w.manager.id);

    // the day no longer counts as unclosed, and may not be closed twice
    const today = await getToday(db, actorOf(w.ba), new Date());
    expect(today.staleShift).toBeNull();
    expect((await closeFor(manager, old.id, { reason: 'sekali lagi' })).status).toBe(409);
  });

  it('is for Managers only: an SPV and a BA are refused', async () => {
    const w = await world();
    const old = await open(db, w.ba, w.o1.id, { now: addDays(new Date(), -2) });
    for (const user of [w.spv, w.ba]) {
      const response = await closeFor(await sessionCookie(db, user), old.id, {
        reason: 'mau coba menutup',
      });
      expect(response.status).toBe(403);
    }
    expect((await db.select().from(shifts).where(eq(shifts.id, old.id)))[0]?.status).toBe('OPEN');
  });

  it('does not hand an empty starting count to the next BA, and a count can be added later', async () => {
    const w = await world();
    const earlier = addDays(new Date(), -5);
    const good = await open(db, w.ba, w.o2.id, { now: earlier, qty: 5 });
    await closeShift(
      db,
      context(w.ba.id),
      actorOf(w.ba),
      { shiftId: good.id, counts: await allCounts(db, 3) },
      addDays(earlier, 0.4),
    );
    const forgotten = await open(db, w.ba, w.o2.id, { now: addDays(new Date(), -2), qty: 8 });
    const manager = await sessionCookie(db, w.manager);
    expect((await closeFor(manager, forgotten.id, { reason: 'lupa menutup' })).status).toBe(200);

    // the day closed for the BA has no closing count, so the older real one is still offered
    const suggestion = await suggestOpening(db, w.o2.id);
    expect(suggestion.counts.every((c) => c.qty === 3)).toBe(true);

    // the Manager adds the closing count afterwards, with a reason; then it is offered
    await updateCounts(
      db,
      context(w.manager.id),
      actorOf(w.manager),
      forgotten.id,
      { kind: 'TUTUP', counts: await allCounts(db, 6), reason: 'dihitung ulang bersama SPV' },
      new Date(),
    );
    const later = await suggestOpening(db, w.o2.id);
    expect(later.counts.every((c) => c.qty === 6)).toBe(true);
  });
});

describe('reopening a closed day (Manager)', () => {
  it('needs a reason, is for Managers only, and is audited with before and after', async () => {
    const w = await world();
    const day = await open(db, w.ba, w.o1.id, { now: addDays(new Date(), -1) });
    await closeShift(
      db,
      context(w.ba.id),
      actorOf(w.ba),
      { shiftId: day.id, counts: await allCounts(db, 2) },
      new Date(),
    );
    const reopen = (cookie: string, body: unknown) =>
      call('POST', '/shifts/{id}/reopen', { cookie, params: { id: day.id }, body });

    expect((await reopen(await sessionCookie(db, w.spv), { reason: 'salah hitung' })).status).toBe(
      403,
    );
    expect((await reopen(await sessionCookie(db, w.ba), { reason: 'salah hitung' })).status).toBe(
      403,
    );
    const manager = await sessionCookie(db, w.manager);
    expect((await reopen(manager, {})).status).toBe(400);
    const done = await reopen(manager, { reason: 'stok akhir salah hitung' });
    expect(done.status).toBe(200);
    expect(done.body.status).toBe('OPEN');

    const [entry] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entityId, day.id), eq(auditLog.action, 'shift.reopened')));
    expect(entry?.reason).toBe('stok akhir salah hitung');
    expect(entry?.before).toMatchObject({ status: 'CLOSED' });
    expect(entry?.after).toMatchObject({ status: 'OPEN' });
    // reopening an open day is a conflict, not a second audit record
    expect((await reopen(manager, { reason: 'sekali lagi' })).status).toBe(409);
  });
});

describe('the outlet chosen by default', () => {
  it('is the outlet the BA used last, not the first in the list', async () => {
    const w = await world();
    const now = new Date();
    // an older day at o1, then the most recent day at o2
    const older = await open(db, w.ba, w.o1.id, { now: addDays(now, -4) });
    await closeShift(
      db,
      context(w.ba.id),
      actorOf(w.ba),
      { shiftId: older.id, counts: await allCounts(db, 1) },
      addDays(now, -4),
    );
    const recent = await open(db, w.ba, w.o2.id, { now: addDays(now, -2) });
    await closeShift(
      db,
      context(w.ba.id),
      actorOf(w.ba),
      { shiftId: recent.id, counts: await allCounts(db, 1) },
      addDays(now, -2),
    );

    const today = await getToday(db, actorOf(w.ba), now);
    expect(today.lastOutletId).toBe(w.o2.id);
    expect(today.outlets.map((o) => o.id)).toContain(w.o1.id);
  });

  it('is empty for a BA with no history, and stays correct when that outlet is taken today', async () => {
    const w = await world();
    const fresh = await getToday(db, actorOf(w.ba), new Date());
    expect(fresh.lastOutletId).toBeNull();

    const now = new Date();
    const earlier = await open(db, w.ba, w.o1.id, { now: addDays(now, -3) });
    await closeShift(
      db,
      context(w.ba.id),
      actorOf(w.ba),
      { shiftId: earlier.id, counts: await allCounts(db, 1) },
      addDays(now, -3),
    );
    // another BA works at o1 today: the screen must not pre-select it
    const other = await createBa(db, w.region.id);
    await openShift(
      db,
      context(other.id),
      actorOf(other),
      {
        clientUuid: crypto.randomUUID(),
        outletId: w.o1.id,
        counts: await allCounts(db, 1),
      },
      now,
    );
    const today = await getToday(db, actorOf(w.ba), now);
    expect(today.lastOutletId).toBe(w.o1.id);
    expect(today.outlets.find((o) => o.id === w.o1.id)?.takenByOther).toBe(true);
  });
});
