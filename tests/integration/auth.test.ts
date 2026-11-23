import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { LOCKOUT_WINDOW_MS, USER_FAILURE_LIMIT } from '../../src/server/auth/login';
import { open as openSealed } from '../../src/server/auth/secrets';
import { totpAt } from '../../src/server/auth/totp';
import { auditLog, recoveryCodes, sessions, users } from '../../src/server/db/schema';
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
      expect(response.body).toMatchObject({ id: user.id, role: 'BA', needsTotpSetup: false });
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

describe('two factor for Manager and SPV', () => {
  it('asks for a code after the password, and a DA is never asked', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const noCode = await login({ username: manager.username, password: PASSWORD });
    expect([noCode.status, noCode.body.code]).toEqual([401, 'TOTP_REQUIRED']);
    expect(noCode.cookie).toBeNull();

    const ba = await makeUser(db, { role: 'BA' });
    expect(
      (await login({ username: ba.username, password: PASSWORD, code: '000000' })).status,
    ).toBe(200);
  });

  it('accepts the current code once, and refuses the same code again', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const code = totpAt(manager.totpSecret as string, Date.now());
    expect((await login({ username: manager.username, password: PASSWORD, code })).status).toBe(
      200,
    );
    const again = await login({ username: manager.username, password: PASSWORD, code });
    expect([again.status, again.body.code]).toEqual([401, 'TOTP_INVALID']);
  });

  it('counts wrong codes as failed attempts and locks like a wrong password', async () => {
    const spv = await makeUser(db, { role: 'SPV' });
    for (let i = 0; i < USER_FAILURE_LIMIT; i++) {
      const response = await login({
        username: spv.username,
        password: PASSWORD,
        code: `99999${i}`,
      });
      expect([response.status, response.body.code]).toEqual([401, 'TOTP_INVALID']);
    }
    const locked = await login({
      username: spv.username,
      password: PASSWORD,
      code: totpAt(spv.totpSecret as string, Date.now()),
    });
    expect([locked.status, locked.body.code]).toEqual([429, 'ACCOUNT_LOCKED']);
  });

  it('a wrong password with a right code is still refused', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const code = totpAt(manager.totpSecret as string, Date.now());
    expect(
      (await login({ username: manager.username, password: 'Salah-Sandi-99', code })).status,
    ).toBe(401);
  });

  it('enrolment: scan, confirm the first code, receive recovery codes, then the code is required', async () => {
    const manager = await makeUser(db, { role: 'MANAGER', totp: 'off' });
    const first = await login({ username: manager.username, password: PASSWORD });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ needsTotpSetup: true, totpEnabled: false });
    const cookie = first.cookie as string;

    // everything else is closed until two factor is on
    expect((await call('GET', '/analytics/live', { cookie })).body.code).toBe(
      'TOTP_SETUP_REQUIRED',
    );

    const setup = await call('POST', '/auth/2fa/setup', { cookie });
    expect(setup.status).toBe(200);
    expect(setup.body.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(setup.body.uri).toContain('otpauth://totp/');
    expect(setup.body.modules.length).toBeGreaterThan(20);

    // the secret is stored sealed, never in the clear
    const [row] = await db.select().from(users).where(eq(users.id, manager.id));
    expect(row?.totpSecretEnc).not.toContain(setup.body.secret);
    expect(openSealed(row?.totpSecretEnc as string)).toBe(setup.body.secret);
    expect(row?.totpEnabledAt).toBeNull();

    const wrong = await call('POST', '/auth/2fa/confirm', { cookie, body: { code: '000000' } });
    expect([wrong.status, wrong.body.code]).toEqual([401, 'TOTP_INVALID']);

    const confirm = await call('POST', '/auth/2fa/confirm', {
      cookie,
      body: { code: totpAt(setup.body.secret, Date.now()) },
    });
    expect(confirm.status).toBe(200);
    expect(confirm.body.recoveryCodes).toHaveLength(8);
    expect(new Set(confirm.body.recoveryCodes).size).toBe(8);

    // stored hashed, unused
    const stored = await db
      .select()
      .from(recoveryCodes)
      .where(eq(recoveryCodes.userId, manager.id));
    expect(stored).toHaveLength(8);
    expect(
      stored.every((c) => c.usedAt === null && !confirm.body.recoveryCodes.includes(c.codeHash)),
    ).toBe(true);

    expect((await call('GET', '/analytics/live', { cookie })).status).toBe(200);
    const next = await login({ username: manager.username, password: PASSWORD });
    expect(next.body.code).toBe('TOTP_REQUIRED');
    // enrolment cannot be started again while it is on
    expect((await call('POST', '/auth/2fa/setup', { cookie })).status).toBe(409);
  });

  it('a recovery code signs in once and then is spent', async () => {
    const manager = await makeUser(db, { role: 'MANAGER', totp: 'off' });
    const cookie = (await login({ username: manager.username, password: PASSWORD }))
      .cookie as string;
    const setup = await call('POST', '/auth/2fa/setup', { cookie });
    const confirm = await call('POST', '/auth/2fa/confirm', {
      cookie,
      body: { code: totpAt(setup.body.secret, Date.now()) },
    });
    const [recovery] = confirm.body.recoveryCodes as string[];

    const used = await login({
      username: manager.username,
      password: PASSWORD,
      code: (recovery as string).toUpperCase(),
    });
    expect(used.status).toBe(200);
    const again = await login({ username: manager.username, password: PASSWORD, code: recovery });
    expect([again.status, again.body.code]).toEqual([401, 'TOTP_INVALID']);
    const audit = await db.select().from(auditLog).where(eq(auditLog.entityId, manager.id));
    expect(audit.some((a) => a.action === 'auth.recovery_code_used')).toBe(true);
  });

  it('new recovery codes need a current code and replace the old ones', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const cookie = await sessionCookie(db, manager);
    const secret = manager.totpSecret as string;
    expect(
      (await call('POST', '/auth/2fa/recovery-codes', { cookie, body: { code: '123456' } })).body
        .code,
    ).toBe('TOTP_INVALID');
    const fresh = await call('POST', '/auth/2fa/recovery-codes', {
      cookie,
      body: { code: totpAt(secret, Date.now() + 30_000) },
    });
    expect(fresh.status).toBe(200);
    expect(fresh.body.recoveryCodes).toHaveLength(8);
    expect((await call('GET', '/auth/2fa', { cookie })).body).toEqual({
      enabled: true,
      recoveryCodesLeft: 8,
    });
  });

  it('only a Manager can switch it off for somebody, who then enrols again', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const spv = await makeUser(db, { role: 'SPV' });
    const old = await sessionCookie(db, spv);
    const reset = await call('POST', '/users/{id}/reset-2fa', {
      cookie: await sessionCookie(db, manager),
      params: { id: spv.id },
    });
    expect(reset.status).toBe(200);
    expect(reset.body.totpEnabled).toBe(false);
    expect((await call('GET', '/auth/me', { cookie: old })).status).toBe(401); // signed out everywhere
    const again = await login({ username: spv.username, password: PASSWORD });
    expect(again.body).toMatchObject({ needsTotpSetup: true });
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
  it('a DA needs a region, and changing role away from DA drops it', async () => {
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
    expect([noRegion.status, noRegion.body.code]).toEqual([400, 'VALIDATION_FAILED']);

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
    expect(back.body.code).toBe('VALIDATION_FAILED'); // a region is needed again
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
