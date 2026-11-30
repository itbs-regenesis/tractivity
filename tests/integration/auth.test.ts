import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { LOCKOUT_WINDOW_MS, USER_FAILURE_LIMIT } from '../../src/server/auth/login';
import { auditLog, sessions } from '../../src/server/db/schema';
import {
  call,
  configureApi,
  freshIp,
  makeUser,
  PASSWORD,
  sessionCookie,
  signIn,
} from './api-helpers';
import { createBa, createRegion } from './fixtures';
import { openConnections } from './helpers';

const { appDb: db } = openConnections();
beforeAll(configureApi);

const login = (body: Record<string, unknown>, ip = freshIp()) =>
  call('POST', '/auth/login', { body, ip });

describe('sign in', () => {
  it('works with the username or the email, in any letter case', async () => {
    const email = `ana${Math.random().toString(36).slice(2, 8)}@tractivity.test`;
    const user = await makeUser(db, { role: 'BA', email });
    for (const who of [user.username, user.username.toUpperCase(), email, email.toUpperCase()]) {
      const response = await login({ username: who, password: PASSWORD });
      expect(response.status, who).toBe(200);
      expect(response.body).toMatchObject({ id: user.id, role: 'BA' });
      expect(response.cookie).toMatch(/^tractivity_session=/);
    }
  });

  it('sets a cookie that script cannot read and the browser keeps to this site', async () => {
    const user = await makeUser(db, { role: 'BA' });
    const response = await login({ username: user.username, password: PASSWORD });
    const cookie = response.setCookies[0] as string;
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/');
  });

  it('gives the same answer for a wrong password, an unknown user and a deactivated account', async () => {
    const user = await makeUser(db, { role: 'BA' });
    const inactive = await makeUser(db, { role: 'BA', isActive: false });
    const answers = await Promise.all([
      login({ username: user.username, password: 'Salah-Sandi-99' }),
      login({ username: 'nobody-here-1', password: PASSWORD }),
      login({ username: inactive.username, password: PASSWORD }),
    ]);
    for (const a of answers)
      expect([a.status, a.body.code, a.body.message]).toEqual([
        401,
        'INVALID_CREDENTIALS',
        answers[0]?.body.message,
      ]);
  });

  it('records a failed sign in in the audit log without a password', async () => {
    const user = await makeUser(db, { role: 'BA' });
    await login({ username: user.username, password: 'Salah-Sandi-99' });
    const rows = await db.select().from(auditLog).where(eq(auditLog.entityId, user.id));
    const failed = rows.find((r) => r.action === 'auth.login_failed');
    expect(failed).toBeDefined();
    expect(failed?.actorUserId).toBeNull();
    expect(JSON.stringify(failed)).not.toContain('Salah-Sandi-99');
  });

  it('locks a username after repeated failures, even for the right password, and says for how long', async () => {
    const user = await makeUser(db, { role: 'BA' });
    for (let i = 0; i < USER_FAILURE_LIMIT; i++) {
      expect((await login({ username: user.username, password: `Salah-${i}-xxxx` })).status).toBe(
        401,
      );
    }
    const locked = await login({ username: user.username, password: PASSWORD });
    expect([locked.status, locked.body.code]).toEqual([429, 'ACCOUNT_LOCKED']);
    expect(locked.body.details.retryAfterSeconds).toBeGreaterThan(0);
    expect(locked.body.details.retryAfterSeconds).toBeLessThanOrEqual(LOCKOUT_WINDOW_MS / 1000);
    expect(locked.headers.get('retry-after')).not.toBeNull();
    // another account is not affected
    const other = await makeUser(db, { role: 'BA' });
    expect((await login({ username: other.username, password: PASSWORD })).status).toBe(200);
  });

  it('a success clears the failure count of that username', async () => {
    const user = await makeUser(db, { role: 'BA' });
    for (let i = 0; i < USER_FAILURE_LIMIT - 1; i++)
      await login({ username: user.username, password: `Salah-${i}-xxxx` });
    expect((await login({ username: user.username, password: PASSWORD })).status).toBe(200);
    for (let i = 0; i < USER_FAILURE_LIMIT - 1; i++)
      await login({ username: user.username, password: `Salah-${i}-yyyy` });
    expect((await login({ username: user.username, password: PASSWORD })).status).toBe(200);
  });

  it('logout ends the session', async () => {
    const user = await makeUser(db, { role: 'BA' });
    const cookie = await signIn(user);
    expect((await call('GET', '/auth/me', { cookie })).status).toBe(200);
    expect((await call('POST', '/auth/logout', { cookie })).status).toBe(200);
    expect((await call('GET', '/auth/me', { cookie })).status).toBe(401);
  });
});

describe('password and sessions', () => {
  it('changing the password needs the current one and follows the policy', async () => {
    const user = await makeUser(db, { role: 'BA', mustChangePassword: true });
    const cookie = await sessionCookie(db, user);
    const wrong = await call('POST', '/auth/change-password', {
      cookie,
      body: { currentPassword: 'Salah-Sandi-99', newPassword: 'Sandi-Baru-2026' },
    });
    expect(wrong.status).toBe(401);
    for (const [newPassword, reason] of [
      ['pendek', 'too_short'],
      ['Password123', 'common'],
      [`xx-${user.username}-xx`, 'contains_username'],
      [PASSWORD, 'same_as_current'],
    ] as const) {
      const response = await call('POST', '/auth/change-password', {
        cookie,
        body: { currentPassword: PASSWORD, newPassword },
      });
      expect([response.status, response.body.code, response.body.details.reason]).toEqual([
        400,
        'WEAK_PASSWORD',
        reason,
      ]);
    }
    const ok = await call('POST', '/auth/change-password', {
      cookie,
      body: { currentPassword: PASSWORD, newPassword: 'Sandi-Baru-2026' },
    });
    expect(ok.status).toBe(200);
    const me = await call('GET', '/auth/me', { cookie: ok.cookie });
    expect(me.body.mustChangePassword).toBe(false);
    expect((await login({ username: user.username, password: 'Sandi-Baru-2026' })).status).toBe(
      200,
    );
    expect((await login({ username: user.username, password: PASSWORD })).status).toBe(401);
  });

  it('changing it ends every session and hands this device a new one', async () => {
    const user = await makeUser(db, { role: 'BA' });
    const here = await sessionCookie(db, user);
    const elsewhere = await sessionCookie(db, user);
    const changed = await call('POST', '/auth/change-password', {
      cookie: here,
      body: { currentPassword: PASSWORD, newPassword: 'Sandi-Baru-2026' },
    });
    expect(changed.status).toBe(200);
    // the token used for the change is dead, as is every other; a new one came with the answer
    expect((await call('GET', '/auth/me', { cookie: here })).status).toBe(401);
    expect((await call('GET', '/auth/me', { cookie: elsewhere })).status).toBe(401);
    expect(changed.cookie).toBeTruthy();
    expect(changed.cookie).not.toBe(here);
    expect((await call('GET', '/auth/me', { cookie: changed.cookie })).status).toBe(200);
  });

  it('lists own devices and revokes one of them, but not somebody else', async () => {
    const user = await makeUser(db, { role: 'BA' });
    const other = await makeUser(db, { role: 'BA' });
    const here = await sessionCookie(db, user);
    const second = await sessionCookie(db, user);
    const list = await call('GET', '/auth/sessions', { cookie: here });
    expect(list.body.items).toHaveLength(2);
    expect(list.body.items.filter((s: { current: boolean }) => s.current)).toHaveLength(1);
    const theirs = await db.select().from(sessions).where(eq(sessions.userId, other.id));
    await sessionCookie(db, other);
    const [victim] = await db.select().from(sessions).where(eq(sessions.userId, other.id));
    expect(theirs.length + 1).toBeGreaterThan(0);
    expect(
      (
        await call('DELETE', '/auth/sessions/{id}', {
          cookie: here,
          params: { id: victim?.id as string },
        })
      ).status,
    ).toBe(404);
    const target = list.body.items.find((s: { current: boolean }) => !s.current);
    expect(
      (await call('DELETE', '/auth/sessions/{id}', { cookie: here, params: { id: target.id } }))
        .status,
    ).toBe(200);
    expect((await call('GET', '/auth/me', { cookie: second })).status).toBe(401);
  });

  it('a DA created by a Manager must change the temporary password before anything else', async () => {
    const region = await createRegion(db);
    const manager = await makeUser(db, { role: 'MANAGER' });
    const created = await call('POST', '/users', {
      cookie: await sessionCookie(db, manager),
      body: {
        username: `ba${Math.random().toString(36).slice(2, 8)}`,
        fullName: 'DA Baru',
        role: 'BA',
        regionId: region.id,
      },
    });
    expect(created.status).toBe(201);
    expect(created.body.temporaryPassword.length).toBeGreaterThanOrEqual(10);
    const signedIn = await login({
      username: created.body.user.username,
      password: created.body.temporaryPassword,
    });
    expect(signedIn.body.mustChangePassword).toBe(true);
    expect((await call('GET', '/today', { cookie: signedIn.cookie as string })).body.code).toBe(
      'PASSWORD_CHANGE_REQUIRED',
    );
  });
});

describe('accounts', () => {
  it('a DA may start without a main region (D167), and changing role away from DA drops it', async () => {
    const region = await createRegion(db);
    const manager = await makeUser(db, { role: 'MANAGER' });
    const cookie = await sessionCookie(db, manager);
    const noRegion = await call('POST', '/users', {
      cookie,
      body: {
        username: `x${Math.random().toString(36).slice(2, 8)}`,
        fullName: 'Tanpa Wilayah',
        role: 'BA',
      },
    });
    // the stores a DA works at are assigned separately; the main region follows from them
    expect(noRegion.status).toBe(201);
    expect(noRegion.body.user).toMatchObject({ role: 'BA', regionId: null });

    const ba = await createBa(db, region.id);
    const promoted = await call('PATCH', '/users/{id}', {
      cookie,
      params: { id: ba.id },
      body: { role: 'SPV' },
    });
    expect(promoted.status).toBe(200);
    expect(promoted.body).toMatchObject({ role: 'SPV', regionId: null });
    const back = await call('PATCH', '/users/{id}', {
      cookie,
      params: { id: ba.id },
      body: { role: 'BA' },
    });
    expect(back.status).toBe(200); // a DA again, without a main region until stores are assigned
  });

  it('nobody locks themselves out, and the last Manager is protected', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const cookie = await sessionCookie(db, manager);
    expect(
      (
        await call('PATCH', '/users/{id}', {
          cookie,
          params: { id: manager.id },
          body: { isActive: false },
        })
      ).body.code,
    ).toBe('FORBIDDEN');
    expect(
      (
        await call('PATCH', '/users/{id}', {
          cookie,
          params: { id: manager.id },
          body: { role: 'SPV' },
        })
      ).body.code,
    ).toBe('FORBIDDEN');
  });

  it('usernames and emails stay unique', async () => {
    const region = await createRegion(db);
    const manager = await makeUser(db, { role: 'MANAGER' });
    const cookie = await sessionCookie(db, manager);
    const first = await call('POST', '/users', {
      cookie,
      body: {
        username: `dup${Math.random().toString(36).slice(2, 7)}`,
        fullName: 'Satu',
        role: 'BA',
        regionId: region.id,
        email: `dup${Math.random().toString(36).slice(2, 7)}@x.id`,
      },
    });
    expect(first.status).toBe(201);
    const sameName = await call('POST', '/users', {
      cookie,
      body: {
        username: first.body.user.username,
        fullName: 'Dua',
        role: 'BA',
        regionId: region.id,
      },
    });
    expect([sameName.status, sameName.body.details.field]).toEqual([409, 'username']);
    const sameEmail = await call('POST', '/users', {
      cookie,
      body: {
        username: `new${Math.random().toString(36).slice(2, 7)}`,
        fullName: 'Tiga',
        role: 'BA',
        regionId: region.id,
        email: first.body.user.email.toUpperCase(),
      },
    });
    expect([sameEmail.status, sameEmail.body.details.field]).toEqual([409, 'email']);
  });

  it('every account change leaves an audit record that never holds a secret', async () => {
    const region = await createRegion(db);
    const manager = await makeUser(db, { role: 'MANAGER' });
    const cookie = await sessionCookie(db, manager);
    const created = await call('POST', '/users', {
      cookie,
      body: {
        username: `aud${Math.random().toString(36).slice(2, 8)}`,
        fullName: 'Audit Uji',
        role: 'BA',
        regionId: region.id,
      },
    });
    await call('PATCH', '/users/{id}', {
      cookie,
      params: { id: created.body.user.id },
      body: { fullName: 'Audit Diubah' },
    });
    await call('POST', '/users/{id}/reset-password', {
      cookie,
      params: { id: created.body.user.id },
    });
    const rows = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.entityId, created.body.user.id));
    expect(rows.map((r) => r.action).sort()).toEqual([
      'user.created',
      'user.password_reset',
      'user.updated',
    ]);
    expect(rows.every((r) => r.actorUserId === manager.id)).toBe(true);
    const text = JSON.stringify(rows);
    expect(text).not.toContain(created.body.temporaryPassword);
    expect(text).not.toMatch(/argon2|password_hash|passwordHash/);
  });
});
