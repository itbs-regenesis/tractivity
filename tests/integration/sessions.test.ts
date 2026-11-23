import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  createSession,
  DEFAULT_SESSION_POLICY,
  resetSessionPolicyCache,
  resolveSession,
} from '../../src/server/auth/sessions';
import { auditLog, sessions } from '../../src/server/db/schema';
import { call, configureApi, makeUser, PASSWORD, sessionCookie, signIn } from './api-helpers';
import { openConnections } from './helpers';

const { appDb: db } = openConnections();
beforeAll(configureApi);

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const T0 = new Date('2027-03-01T03:00:00.000Z');
const at = (ms: number) => new Date(T0.getTime() + ms);

async function sessionAt(start: Date = T0) {
  const user = await makeUser(db, { role: 'BA' });
  const { token, sessionId } = await createSession(db, {
    userId: user.id,
    userAgent: 'vitest',
    ip: null,
    now: start,
    policy: DEFAULT_SESSION_POLICY,
  });
  return { user, token, sessionId };
}
const resolve = (token: string, now: Date, touch = true) =>
  resolveSession(db, token, now, { touch, policy: DEFAULT_SESSION_POLICY });

describe('the session ends after 20 minutes without activity (server side)', () => {
  it('is alive at 19 minutes and over at 20 when nothing happened in between', async () => {
    const early = await sessionAt();
    expect(await resolve(early.token, at(19 * MIN))).not.toBeNull();
    const late = await sessionAt();
    expect(await resolve(late.token, at(20 * MIN))).toBeNull();
  });

  it('marks the ended session revoked and audits it exactly once', async () => {
    const { user, token, sessionId } = await sessionAt();
    expect(await resolve(token, at(21 * MIN))).toBeNull();
    expect(await resolve(token, at(22 * MIN))).toBeNull();
    const [row] = await db.select().from(sessions).where(eq(sessions.id, sessionId));
    expect(row?.revokedAt).not.toBeNull();
    const audit = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entityId, sessionId), eq(auditLog.action, 'auth.session_expired')));
    expect(audit).toHaveLength(1);
    expect(audit[0]?.actorUserId).toBe(user.id);
    expect(audit[0]?.after).toEqual({ why: 'idle' });
  });

  it('activity extends the session, in steps, as long as the person keeps going', async () => {
    const { token } = await sessionAt();
    for (let minute = 10; minute <= 100; minute += 10) {
      expect(await resolve(token, at(minute * MIN)), `minute ${minute}`).not.toBeNull();
    }
    expect(await resolve(token, at(100 * MIN + 21 * MIN))).toBeNull();
  });

  it('a background request never extends it: it may use a live session but not keep it alive', async () => {
    const { token } = await sessionAt();
    expect(await resolve(token, at(10 * MIN), false)).not.toBeNull();
    expect(await resolve(token, at(19 * MIN), false)).not.toBeNull();
    // nothing the person did since minute 0: it ends at 20, however much was polled
    expect(await resolve(token, at(20 * MIN), false)).toBeNull();
  });
});

describe('the session ends 12 hours after sign in, whatever the activity', () => {
  it('stops an always active session at the absolute limit', async () => {
    const { token, sessionId } = await sessionAt();
    for (let minute = 15; minute < 12 * 60; minute += 15) {
      expect(await resolve(token, at(minute * MIN)), `minute ${minute}`).not.toBeNull();
    }
    expect(await resolve(token, at(12 * HOUR))).toBeNull();
    const audit = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entityId, sessionId), eq(auditLog.action, 'auth.session_expired')));
    expect(audit[0]?.after).toEqual({ why: 'absolute' });
  });
});

describe('what counts as activity at the API', () => {
  async function ageBy(token: string, ms: number) {
    // makes the session look as if its last activity were `ms` ago
    const when = new Date(Date.now() - ms);
    const { sql } = await import('drizzle-orm');
    await db.execute(sql`update sessions set last_seen_at = ${when.toISOString()}::timestamptz
      where token_hash = encode(sha256(${token}::bytea), 'hex')`);
  }
  const lastSeen = async (sessionId: string) =>
    (await db.select().from(sessions).where(eq(sessions.id, sessionId)))[0]?.lastSeenAt as Date;

  it('a read (a poll) does not move it, the activity ping and an action do, a flagged background write does not', async () => {
    resetSessionPolicyCache();
    const { token, sessionId } = await sessionAt(new Date());
    const cookie = `tractivity_session=${token}`;
    await ageBy(token, 10 * MIN);
    const before = (await lastSeen(sessionId)).getTime();

    await call('GET', '/auth/me', { cookie });
    expect((await lastSeen(sessionId)).getTime()).toBe(before);

    const background = await call('POST', '/auth/activity', {
      cookie,
      headers: { 'x-tractivity-background': '1' },
    });
    expect(background.status).toBe(200);
    expect((await lastSeen(sessionId)).getTime()).toBe(before);

    const ping = await call('POST', '/auth/activity', { cookie });
    expect(ping.status).toBe(200);
    expect((await lastSeen(sessionId)).getTime()).toBeGreaterThan(before + 9 * MIN);
  });

  it('answers 401 once the idle time is over, with the cookie still present', async () => {
    const { token } = await sessionAt(new Date());
    const cookie = `tractivity_session=${token}`;
    await ageBy(token, 21 * MIN);
    const res = await call('GET', '/auth/me', { cookie });
    expect([res.status, res.body.code]).toEqual([401, 'UNAUTHENTICATED']);
  });

  it('the sign in cookie is a session cookie with no lifetime', async () => {
    const user = await makeUser(db, { role: 'BA' });
    const res = await call('POST', '/auth/login', {
      body: { username: user.username, password: PASSWORD },
    });
    const set = res.setCookies.find((c) => c.startsWith('tractivity_session='));
    expect(set).toMatch(/HttpOnly/);
    expect(set).toMatch(/SameSite=Lax/);
    expect(set).not.toMatch(/Max-Age|Expires/i);
  });
});

describe('the limits are settings only the Superadmin changes', () => {
  it('a Manager cannot change them but can save the rest of the form; the Superadmin can, within 5 to 60', async () => {
    const manager = await sessionCookie(db, await makeUser(db, { role: 'MANAGER' }));
    const denied = await call('PATCH', '/settings', {
      cookie: manager,
      body: { session_idle_minutes: 30 },
    });
    expect(denied.status).toBe(403);
    // sending the unchanged value is not a change
    const unchanged = await call('PATCH', '/settings', {
      cookie: manager,
      body: { session_idle_minutes: 20, low_stock_units: 4 },
    });
    expect(unchanged.status).toBe(200);
    await call('PATCH', '/settings', { cookie: manager, body: { low_stock_units: 3 } });

    const admin = await sessionCookie(db, await makeUser(db, { role: 'SUPERADMIN' }));
    for (const bad of [4, 61, 12.5]) {
      const res = await call('PATCH', '/settings', {
        cookie: admin,
        body: { session_idle_minutes: bad },
      });
      expect(res.status, String(bad)).toBe(400);
    }
    const ok = await call('PATCH', '/settings', {
      cookie: admin,
      body: { session_idle_minutes: 30, session_absolute_hours: 10 },
    });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ session_idle_minutes: 30, session_absolute_hours: 10 });

    // the new idle time is in force at once
    resetSessionPolicyCache();
    const { token } = await (async () => {
      const user = await makeUser(db, { role: 'BA' });
      return createSession(db, { userId: user.id, userAgent: null, ip: null, now: T0 });
    })();
    expect(await resolveSession(db, token, at(25 * MIN))).not.toBeNull(); // 25 < 30
    await call('PATCH', '/settings', {
      cookie: admin,
      body: { session_idle_minutes: 20, session_absolute_hours: 12 },
    });
    resetSessionPolicyCache();
  });
});

describe('sign in and out keep working', () => {
  it('signs in, reads, and signs out; the session is gone afterwards', async () => {
    const user = await makeUser(db, { role: 'SPV' });
    const cookie = await signIn(user);
    expect((await call('GET', '/auth/me', { cookie })).status).toBe(200);
    expect((await call('POST', '/auth/logout', { cookie })).status).toBe(200);
    expect((await call('GET', '/auth/me', { cookie })).status).toBe(401);
  });
});

describe('sign in protections that replace the second factor (D151)', () => {
  it('a streak of failures locks the username and is written down exactly once', async () => {
    const user = await makeUser(db, { role: 'MANAGER' });
    const ip = '10.99.1.1';
    for (let i = 0; i < 5; i++) {
      const res = await call('POST', '/auth/login', {
        body: { username: user.username, password: 'salah-salah-1' },
        ip,
      });
      expect([res.status, res.body.code]).toEqual([401, 'INVALID_CREDENTIALS']);
    }
    // the sixth is refused as locked, even with the right password, and writes no second streak entry
    const locked = await call('POST', '/auth/login', {
      body: { username: user.username, password: PASSWORD },
      ip,
    });
    expect([locked.status, locked.body.code]).toEqual([429, 'ACCOUNT_LOCKED']);
    const streaks = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entityId, user.id), eq(auditLog.action, 'auth.login_streak')));
    expect(streaks).toHaveLength(1);
  });

  it('answers the same for an unknown username and a wrong password', async () => {
    const user = await makeUser(db, { role: 'BA' });
    const wrong = await call('POST', '/auth/login', {
      body: { username: user.username, password: 'salah-salah-1' },
    });
    const unknown = await call('POST', '/auth/login', {
      body: { username: 'tidak.ada.orang', password: 'salah-salah-1' },
    });
    expect([wrong.status, wrong.body.code, wrong.body.message]).toEqual([
      unknown.status,
      unknown.body.code,
      unknown.body.message,
    ]);
  });

  it('signs in case insensitively and ignores blanks around the username', async () => {
    const user = await makeUser(db, { role: 'SPV' });
    const res = await call('POST', '/auth/login', {
      body: { username: `  ${user.username.toUpperCase()}  `, password: PASSWORD },
    });
    expect(res.status).toBe(200);
  });

  it('no role is asked for a code any more', async () => {
    for (const role of ['BA', 'SPV', 'MANAGER', 'SUPERADMIN'] as const) {
      const user = await makeUser(db, { role });
      const res = await call('POST', '/auth/login', {
        body: { username: user.username, password: PASSWORD },
      });
      expect([role, res.status]).toEqual([role, 200]);
      expect(res.body).not.toHaveProperty('needsTotpSetup');
    }
  });
});
