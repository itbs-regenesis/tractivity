import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { isAppError } from '../../src/domain/errors';
import { login } from '../../src/server/auth/login';
import {
  createSession,
  resolveSession,
  SESSION_ABSOLUTE_MS,
  SESSION_IDLE_MS,
} from '../../src/server/auth/sessions';
import { auditLog, loginAttempts, sessions, users } from '../../src/server/db/schema';
import { call, configureApi, freshIp, makeUser, PASSWORD, signIn } from './api-helpers';
import { openConnections } from './helpers';

const { appDb: db } = openConnections();
beforeAll(configureApi);

const ctx = { requestId: 'test', ip: null };
const DAY = 24 * 60 * 60 * 1000;
const minutes = (n: number) => n * 60 * 1000;

describe('signing in', () => {
  it('returns the user, sets an httpOnly SameSite=Lax cookie, and never the password hash', async () => {
    const user = await makeUser(db);
    const response = await call('POST', '/auth/login', {
      body: { username: user.username, password: PASSWORD },
    });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: user.id,
      username: user.username,
      fullName: `Uji ${user.username}`,
      role: 'sales',
      mustChangePassword: false,
    });
    const cookie = response.setCookies[0] ?? '';
    expect(cookie).toMatch(/^uriage_session=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(JSON.stringify(response.body)).not.toMatch(/argon2|passwordHash/);
  });

  it('stores only the hash of the token', async () => {
    const user = await makeUser(db);
    const cookie = await signIn(user);
    const token = cookie.split('=')[1] ?? '';
    const rows = await db.select().from(sessions).where(eq(sessions.userId, user.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it('answers a wrong password, an unknown user and an inactive account identically', async () => {
    const user = await makeUser(db);
    const inactive = await makeUser(db, { isActive: false });
    const attempts = await Promise.all([
      call('POST', '/auth/login', {
        body: { username: user.username, password: 'Salah-Banget-1' },
      }),
      call('POST', '/auth/login', { body: { username: 'tidak-ada-orang', password: PASSWORD } }),
      call('POST', '/auth/login', { body: { username: inactive.username, password: PASSWORD } }),
    ]);
    const normalized = attempts.map((a) => ({ status: a.status, ...a.body, requestId: undefined }));
    expect(normalized[0]).toEqual({
      status: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Nama pengguna atau kata sandi salah.',
      details: {},
      requestId: undefined,
    });
    expect(normalized[1]).toEqual(normalized[0]);
    expect(normalized[2]).toEqual(normalized[0]);
    expect(attempts.every((a) => a.cookie === null)).toBe(true);
  });

  it('does the same work for an unknown user as for a wrong password (a hash is verified)', async () => {
    await call('POST', '/auth/login', { body: { username: 'warmup-user', password: PASSWORD } }); // builds the dummy hash
    const started = performance.now();
    await call('POST', '/auth/login', {
      body: { username: 'someone-who-does-not-exist', password: PASSWORD },
    });
    expect(performance.now() - started).toBeGreaterThan(5); // an argon2 verification cannot be skipped
  });

  it('matches the username without caring about case or spaces', async () => {
    const user = await makeUser(db);
    const response = await call('POST', '/auth/login', {
      body: { username: `  ${user.username.toUpperCase()} `, password: PASSWORD },
    });
    expect(response.status).toBe(200);
  });

  it('validates the body', async () => {
    const response = await call('POST', '/auth/login', { body: { username: 'x' } });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('VALIDATION_FAILED');
    expect(response.body.details.fields[0].path).toBe('password');
  });

  it('writes audit records for success and failure, without any secret', async () => {
    const user = await makeUser(db);
    const ip = freshIp();
    await call('POST', '/auth/login', {
      body: { username: user.username, password: 'Salah-Banget-1' },
      ip,
    });
    await call('POST', '/auth/login', {
      body: { username: user.username, password: PASSWORD },
      ip,
    });
    const rows = await db.select().from(auditLog).where(eq(auditLog.ip, ip));
    expect(rows.map((r) => r.action).sort()).toEqual(['auth.login', 'auth.login_failed']);
    expect(JSON.stringify(rows)).not.toMatch(/Salah-Banget|Kopi-Susu|argon2/);
    expect(rows.find((r) => r.action === 'auth.login')?.actorUserId).toBe(user.id);
  });
});

describe('throttling and lockout', () => {
  const attempt = (username: string, password: string, ip: string | null, now: Date) =>
    login(db, { username, password, ip, userAgent: null, now }, ctx);

  it('locks a username after 5 failures, even for the right password, then lifts', async () => {
    const user = await makeUser(db);
    const t0 = Date.now();
    for (let i = 0; i < 5; i++) {
      await expect(
        attempt(user.username, 'Salah-Banget-1', null, new Date(t0 + i * 1000)),
      ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    }
    const locked = await attempt(user.username, PASSWORD, null, new Date(t0 + 6000)).catch(
      (e: unknown) => e,
    );
    expect(isAppError(locked, 'ACCOUNT_LOCKED')).toBe(true);
    const wait = (locked as { details: { retryAfterSeconds: number } }).details.retryAfterSeconds;
    expect(wait).toBeGreaterThan(14 * 60);
    expect(wait).toBeLessThanOrEqual(15 * 60);

    // after the window the correct password works again
    const result = await attempt(user.username, PASSWORD, null, new Date(t0 + minutes(16)));
    expect(result.user.id).toBe(user.id);
  });

  it('a correct sign in clears the failure count', async () => {
    const user = await makeUser(db);
    const t0 = Date.now();
    let step = 0;
    const next = () => new Date(t0 + 1000 * ++step);
    for (let i = 0; i < 4; i++)
      await attempt(user.username, 'Salah-Banget-1', null, next()).catch(() => undefined);
    await attempt(user.username, PASSWORD, null, next()); // success resets
    for (let i = 0; i < 4; i++)
      await attempt(user.username, 'Salah-Banget-1', null, next()).catch(() => undefined);
    await expect(attempt(user.username, PASSWORD, null, next())).resolves.toBeDefined(); // 4 since success: not locked
  });

  it('answers 429 with Retry-After and a message in minutes over HTTP', async () => {
    const user = await makeUser(db);
    for (let i = 0; i < 5; i++) {
      await call('POST', '/auth/login', {
        body: { username: user.username, password: 'Salah-Banget-1' },
      });
    }
    const response = await call('POST', '/auth/login', {
      body: { username: user.username, password: PASSWORD },
    });
    expect(response.status).toBe(429);
    expect(response.body.code).toBe('ACCOUNT_LOCKED');
    expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(response.body.message).toMatch(/Coba lagi dalam \d+ menit/);
    expect(response.cookie).toBeNull();
  });

  it('locks an address after 20 failures across different usernames', async () => {
    const ip = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
    const t0 = Date.now();
    for (let i = 0; i < 20; i++) {
      await attempt(`probe-${i}-${Date.now()}`, 'Salah-Banget-1', ip, new Date(t0 + i * 100)).catch(
        () => undefined,
      );
    }
    const victim = await makeUser(db);
    const blocked = await attempt(victim.username, PASSWORD, ip, new Date(t0 + 3000)).catch(
      (e: unknown) => e,
    );
    expect(isAppError(blocked, 'ACCOUNT_LOCKED')).toBe(true);
    // a different address is unaffected
    await expect(
      attempt(victim.username, PASSWORD, '198.51.100.7', new Date(t0 + 3000)),
    ).resolves.toBeDefined();
  });

  it('also throttles guesses at usernames that do not exist', async () => {
    const name = `ghost-${Date.now()}`;
    const t0 = Date.now();
    for (let i = 0; i < 5; i++)
      await attempt(name, 'x', null, new Date(t0 + i * 100)).catch(() => undefined);
    const error = await attempt(name, 'x', null, new Date(t0 + 1000)).catch((e: unknown) => e);
    expect(isAppError(error, 'ACCOUNT_LOCKED')).toBe(true);
  });

  it('prunes old attempts', async () => {
    const user = await makeUser(db);
    await attempt(user.username, 'Salah-Banget-1', null, new Date(Date.now() - 3 * DAY)).catch(
      () => undefined,
    );
    await attempt(user.username, PASSWORD, null, new Date());
    const old = await db
      .select()
      .from(loginAttempts)
      .where(eq(loginAttempts.username, user.username));
    expect(old.every((r) => r.createdAt.getTime() > Date.now() - DAY)).toBe(true);
  });
});

describe('forced password change', () => {
  it('blocks everything except me, logout and change-password until the password is changed', async () => {
    const user = await makeUser(db, { mustChangePassword: true });
    const cookie = await signIn(user);

    const me = await call('GET', '/auth/me', { cookie });
    expect(me.status).toBe(200);
    expect(me.body.mustChangePassword).toBe(true);

    for (const [method, path] of [
      ['GET', '/products'],
      ['GET', '/outlets'],
      ['GET', '/auth/sessions'],
    ] as const) {
      const blocked = await call(method, path, { cookie });
      expect(blocked.status, path).toBe(403);
      expect(blocked.body.code, path).toBe('PASSWORD_CHANGE_REQUIRED');
    }
  });

  it('refuses a weak or unchanged password and a wrong current password', async () => {
    const user = await makeUser(db, { mustChangePassword: true });
    const cookie = await signIn(user);
    const change = (currentPassword: string, newPassword: string) =>
      call('POST', '/auth/change-password', { cookie, body: { currentPassword, newPassword } });

    const weak = await change(PASSWORD, 'pendek');
    expect([weak.status, weak.body.code, weak.body.details.reason]).toEqual([
      400,
      'WEAK_PASSWORD',
      'too_short',
    ]);
    const common = await change(PASSWORD, 'Password123');
    expect(common.body.details.reason).toBe('common');
    const same = await change(PASSWORD, PASSWORD);
    expect(same.body.details.reason).toBe('same_as_current');
    const wrong = await change('Bukan-Sandi-Saya', 'Sandi-Baru-Aman-26');
    expect([wrong.status, wrong.body.code]).toEqual([401, 'INVALID_CREDENTIALS']);

    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    expect(row?.mustChangePassword).toBe(true); // nothing changed
  });

  it('after a good change: access opens, the new password works, other devices are signed out', async () => {
    const user = await makeUser(db, { mustChangePassword: true });
    const phone = await signIn(user);
    const tablet = await signIn(user);

    const changed = await call('POST', '/auth/change-password', {
      cookie: phone,
      body: { currentPassword: PASSWORD, newPassword: 'Sandi-Baru-Aman-26' },
    });
    expect(changed.status).toBe(200);

    expect((await call('GET', '/products', { cookie: phone })).status).toBe(200);
    expect((await call('GET', '/auth/me', { cookie: tablet })).status).toBe(401); // signed out
    const oldLogin = await call('POST', '/auth/login', {
      body: { username: user.username, password: PASSWORD },
    });
    expect(oldLogin.status).toBe(401);
    const newLogin = await call('POST', '/auth/login', {
      body: { username: user.username, password: 'Sandi-Baru-Aman-26' },
    });
    expect(newLogin.status).toBe(200);
    expect(newLogin.body.mustChangePassword).toBe(false);
  });

  it('refuses a password that contains the username', async () => {
    const user = await makeUser(db);
    const cookie = await signIn(user);
    const response = await call('POST', '/auth/change-password', {
      cookie,
      body: { currentPassword: PASSWORD, newPassword: `x-${user.username}-y-z` },
    });
    expect(response.body.details.reason).toBe('contains_username');
  });
});

describe('sessions', () => {
  async function freshSession() {
    const user = await makeUser(db);
    const t0 = new Date();
    const { token, sessionId } = await createSession(db, {
      userId: user.id,
      userAgent: 'ua',
      ip: null,
      now: t0,
    });
    return { user, token, sessionId, t0 };
  }

  it('expires after 30 days without use', async () => {
    const { token, t0 } = await freshSession();
    expect(
      await resolveSession(db, token, new Date(t0.getTime() + SESSION_IDLE_MS - 1000)),
    ).not.toBeNull();
    const second = await freshSession();
    expect(
      await resolveSession(
        db,
        second.token,
        new Date(second.t0.getTime() + SESSION_IDLE_MS + 1000),
      ),
    ).toBeNull();
  });

  it('slides forward with use but never past the absolute 90 day limit', async () => {
    const { token, t0 } = await freshSession();
    // used every 29 days: stays valid through day 87
    for (const day of [29, 58, 87]) {
      expect(
        await resolveSession(db, token, new Date(t0.getTime() + day * DAY)),
        `day ${day}`,
      ).not.toBeNull();
    }
    // day 89 is still inside the absolute limit; day 91 is not, even though it was used 4 days earlier
    expect(await resolveSession(db, token, new Date(t0.getTime() + 89 * DAY))).not.toBeNull();
    expect(
      await resolveSession(db, token, new Date(t0.getTime() + SESSION_ABSOLUTE_MS + DAY)),
    ).toBeNull();
  });

  it('does not write on every request, only about once an hour', async () => {
    const { token, sessionId, t0 } = await freshSession();
    await resolveSession(db, token, new Date(t0.getTime() + minutes(5)));
    const [soon] = await db.select().from(sessions).where(eq(sessions.id, sessionId));
    expect(soon?.lastSeenAt.getTime()).toBe(t0.getTime());
    await resolveSession(db, token, new Date(t0.getTime() + minutes(61)));
    const [later] = await db.select().from(sessions).where(eq(sessions.id, sessionId));
    expect(later?.lastSeenAt.getTime()).toBe(t0.getTime() + minutes(61));
  });

  it('is invalid once revoked, or once the user is deactivated', async () => {
    const a = await freshSession();
    await db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, a.sessionId));
    expect(await resolveSession(db, a.token, a.t0)).toBeNull();

    const b = await freshSession();
    await db.update(users).set({ isActive: false }).where(eq(users.id, b.user.id));
    expect(await resolveSession(db, b.token, b.t0)).toBeNull();
  });

  it('rejects an unknown or tampered token', async () => {
    const { token, t0 } = await freshSession();
    expect(await resolveSession(db, `${token}x`, t0)).toBeNull();
    expect(await resolveSession(db, 'nonsense', t0)).toBeNull();
  });

  it('logout signs out this device only, and the cookie is cleared', async () => {
    const user = await makeUser(db);
    const phone = await signIn(user);
    const tablet = await signIn(user);
    const out = await call('POST', '/auth/logout', { cookie: phone });
    expect(out.status).toBe(200);
    expect(out.setCookies[0]).toMatch(/Max-Age=0/);
    expect((await call('GET', '/auth/me', { cookie: phone })).status).toBe(401);
    expect((await call('GET', '/auth/me', { cookie: tablet })).status).toBe(200);
  });

  it('lists own devices with the current one marked, and revokes one by id', async () => {
    const user = await makeUser(db);
    const phone = await signIn(user);
    const tablet = await signIn(user);
    const list = await call('GET', '/auth/sessions', { cookie: phone });
    expect(list.body.items).toHaveLength(2);
    expect(list.body.items.filter((s: { current: boolean }) => s.current)).toHaveLength(1);
    expect(list.body.items[0].userAgent).toBe('vitest-agent');

    const other = list.body.items.find((s: { current: boolean }) => !s.current);
    const revoked = await call('DELETE', '/auth/sessions/{id}', {
      cookie: phone,
      params: { id: other.id },
    });
    expect(revoked.status).toBe(200);
    expect((await call('GET', '/auth/me', { cookie: tablet })).status).toBe(401);
    expect(
      (await call('DELETE', '/auth/sessions/{id}', { cookie: phone, params: { id: other.id } }))
        .status,
    ).toBe(404);
  });
});
