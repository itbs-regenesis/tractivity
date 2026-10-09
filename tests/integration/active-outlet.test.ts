import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { isAppError } from '../../src/domain/errors';
import { auditLog, outletSessions, outlets } from '../../src/server/db/schema';
import { getActiveOutlet, selectOutlet } from '../../src/server/services/outlet-session';
import { call, configureApi, makeUser, signIn } from './api-helpers';
import { createOutlet, openConnections } from './helpers';

const { appDb: db, appSql } = openConnections();
beforeAll(configureApi);

const ctx = { requestId: 't', ip: null, actorUserId: null };
// Jakarta is UTC+7: 16:59:59Z is 23:59:59 local, 17:00:00Z is the next business day.
const at = (iso: string) => new Date(iso);

async function openSessions(userId: string) {
  return db.select().from(outletSessions).where(eq(outletSessions.userId, userId));
}

describe('the active outlet', () => {
  it('is none until the BA chooses, then stays for the business day', async () => {
    const user = await makeUser(db);
    const { id } = await createOutlet(db);
    expect(await getActiveOutlet(db, user.id, at('2026-10-09T03:00:00Z'))).toBeNull();

    await selectOutlet(db, ctx, user.id, id, at('2026-10-09T03:00:00Z')); // 10:00 Jakarta
    expect((await getActiveOutlet(db, user.id, at('2026-10-09T09:00:00Z')))?.outlet.id).toBe(id);
    expect((await getActiveOutlet(db, user.id, at('2026-10-09T16:59:59Z')))?.outlet.id).toBe(id); // 23:59:59
  });

  it('is asked again at midnight Jakarta, not at midnight UTC', async () => {
    const user = await makeUser(db);
    const { id } = await createOutlet(db);
    await selectOutlet(db, ctx, user.id, id, at('2026-10-09T03:00:00Z'));
    // 00:00:00 UTC on the 10th is 07:00 Jakarta on the 10th: a new business day already
    expect(await getActiveOutlet(db, user.id, at('2026-10-09T17:00:00Z'))).toBeNull();
    // while 16:59:59 UTC on the 9th is still the same Jakarta day
    expect(await getActiveOutlet(db, user.id, at('2026-10-09T16:59:59Z'))).not.toBeNull();
  });

  it("choosing again after a day change ends the old session at that day's midnight", async () => {
    const user = await makeUser(db);
    const [a, b] = [await createOutlet(db), await createOutlet(db)];
    await selectOutlet(db, ctx, user.id, a.id, at('2026-10-09T03:00:00Z'));
    await selectOutlet(db, ctx, user.id, b.id, at('2026-10-10T02:00:00Z')); // next morning

    const rows = (await openSessions(user.id)).sort(
      (x, y) => x.startedAt.getTime() - y.startedAt.getTime(),
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]?.endedAt?.toISOString()).toBe('2026-10-09T17:00:00.000Z'); // midnight Jakarta
    expect(rows[1]?.endedAt).toBeNull();
    expect((await getActiveOutlet(db, user.id, at('2026-10-10T03:00:00Z')))?.outlet.id).toBe(b.id);
  });

  it('switching outlets the same day closes the previous session: exactly one open at a time', async () => {
    const user = await makeUser(db);
    const [a, b, c] = [await createOutlet(db), await createOutlet(db), await createOutlet(db)];
    await selectOutlet(db, ctx, user.id, a.id, at('2026-10-09T01:00:00Z'));
    await selectOutlet(db, ctx, user.id, b.id, at('2026-10-09T05:00:00Z'));
    await selectOutlet(db, ctx, user.id, c.id, at('2026-10-09T08:00:00Z'));
    const rows = await openSessions(user.id);
    expect(rows).toHaveLength(3);
    expect(rows.filter((r) => r.endedAt === null)).toHaveLength(1);
    const first = rows.find((r) => r.outletId === a.id);
    expect(first?.endedAt?.toISOString()).toBe('2026-10-09T05:00:00.000Z');
    expect((await getActiveOutlet(db, user.id, at('2026-10-09T09:00:00Z')))?.outlet.id).toBe(c.id);
  });

  it('choosing the outlet already active changes nothing', async () => {
    const user = await makeUser(db);
    const { id } = await createOutlet(db);
    const first = await selectOutlet(db, ctx, user.id, id, at('2026-10-09T03:00:00Z'));
    const again = await selectOutlet(db, ctx, user.id, id, at('2026-10-09T06:00:00Z'));
    expect(again.since.getTime()).toBe(first.since.getTime());
    expect(await openSessions(user.id)).toHaveLength(1);
  });

  it('survives ten simultaneous taps without ever opening two sessions', async () => {
    const user = await makeUser(db);
    const list = [await createOutlet(db), await createOutlet(db), await createOutlet(db)];
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) =>
        selectOutlet(db, ctx, user.id, (list[i % 3] as { id: string }).id, new Date()),
      ),
    );
    expect(
      results
        .filter((r) => r.status === 'rejected')
        .map((r) => String((r as PromiseRejectedResult).reason)),
    ).toEqual([]);
    const rows = await openSessions(user.id);
    expect(rows.filter((r) => r.endedAt === null)).toHaveLength(1);
  });

  it('refuses an inactive or unknown outlet, and an outlet deactivated later reads as none', async () => {
    const user = await makeUser(db);
    const { id } = await createOutlet(db);
    await db.update(outlets).set({ isActive: false }).where(eq(outlets.id, id));
    const refused = await selectOutlet(db, ctx, user.id, id, new Date()).catch((e: unknown) => e);
    expect(isAppError(refused, 'OUTLET_NOT_ACTIVE')).toBe(true);
    const missing = await selectOutlet(
      db,
      ctx,
      user.id,
      '0192a000-0000-7000-8000-00000000dead',
      new Date(),
    ).catch((e: unknown) => e);
    expect(isAppError(missing, 'NOT_FOUND')).toBe(true);

    const other = await createOutlet(db);
    await selectOutlet(db, ctx, user.id, other.id, new Date());
    await db.update(outlets).set({ isActive: false }).where(eq(outlets.id, other.id));
    expect(await getActiveOutlet(db, user.id, new Date())).toBeNull();
  });

  it('records the choice in the audit log', async () => {
    const user = await makeUser(db);
    const { id } = await createOutlet(db);
    await selectOutlet(db, { ...ctx, actorUserId: user.id }, user.id, id, new Date());
    const rows = await db.select().from(auditLog).where(eq(auditLog.actorUserId, user.id));
    expect(rows.map((r) => r.action)).toContain('outlet.selected');
  });
});

describe('the picker over HTTP', () => {
  it('lists active outlets with the most recently used first once the BA has history', async () => {
    const spv = await signIn(await makeUser(db, { role: 'spv' }));
    const suffix = Date.now().toString(36).toUpperCase().slice(-5);
    const made: string[] = [];
    for (const name of ['Alfa', 'Bravo', 'Charlie']) {
      const r = await call('POST', '/outlets', {
        cookie: spv,
        body: { code: `P${name[0]}${suffix}`, name: `Picker ${name} ${suffix}`, city: 'Jakarta' },
      });
      expect(r.status).toBe(201);
      made.push(r.body.id);
    }
    const ba = await signIn(await makeUser(db));
    await call('PUT', '/me/outlet', { cookie: ba, body: { outletId: made[2] } });

    const list = await call('GET', '/outlets', {
      cookie: ba,
      query: { q: `Picker `, limit: '100' },
    });
    const mine = list.body.items.filter((o: { name: string }) => o.name.endsWith(suffix));
    expect(mine.map((o: { name: string }) => o.name[7])).toEqual(['A', 'B', 'C']); // server order is by name
    const used = mine.find((o: { id: string }) => o.id === made[2]);
    expect(used.lastUsedAt).not.toBeNull();
    expect(mine.filter((o: { lastUsedAt: string | null }) => o.lastUsedAt !== null)).toHaveLength(
      1,
    );
  });

  it('paginates with a cursor without skipping or repeating', async () => {
    const ba = await signIn(await makeUser(db));
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let guard = 0; guard < 200; guard++) {
      const page = await call('GET', '/outlets', {
        cookie: ba,
        query: { limit: '3', ...(cursor && { cursor }) },
      });
      expect(page.status).toBe(200);
      seen.push(...page.body.items.map((o: { id: string }) => o.id));
      if (!page.body.nextCursor) break;
      cursor = page.body.nextCursor;
    }
    expect(new Set(seen).size).toBe(seen.length);
    const total = await appSql`select count(*)::int as n from outlets where is_active`;
    expect(seen.length).toBe(total[0]?.n);
  });

  it('rejects choosing an inactive outlet with 409 OUTLET_NOT_ACTIVE', async () => {
    const spv = await signIn(await makeUser(db, { role: 'spv' }));
    const suffix = Date.now().toString(36).toUpperCase().slice(-5);
    const made = await call('POST', '/outlets', {
      cookie: spv,
      body: { code: `X${suffix}`, name: 'Outlet Tutup', city: 'Medan' },
    });
    await call('PATCH', '/outlets/{id}', {
      cookie: spv,
      params: { id: made.body.id },
      body: { isActive: false },
    });
    const ba = await signIn(await makeUser(db));
    const response = await call('PUT', '/me/outlet', {
      cookie: ba,
      body: { outletId: made.body.id },
    });
    expect([response.status, response.body.code]).toEqual([409, 'OUTLET_NOT_ACTIVE']);
    expect(response.body.message).toBe('Outlet ini tidak aktif.');
  });
});
