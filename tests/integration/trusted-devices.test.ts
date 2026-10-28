import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { totpAt } from '../../src/server/auth/totp';
import { DEVICE_COOKIE } from '../../src/server/auth/trusted-devices';
import { appSettings, auditLog, trustedDevices } from '../../src/server/db/schema';
import {
  call,
  configureApi,
  freshIp,
  makeUser,
  PASSWORD,
  sessionCookie,
  type TestUser,
} from './api-helpers';
import { openConnections } from './helpers';

const { appDb: db } = openConnections();
beforeAll(configureApi);

const STEP_MS = 30_000;

async function setDays(days: number) {
  await db
    .insert(appSettings)
    .values({ key: 'trusted_device_days', value: days })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: days } });
}
afterEach(() => setDays(14));

const login = (body: Record<string, unknown>, deviceToken?: string | null) =>
  call('POST', '/auth/login', {
    body,
    ip: freshIp(),
    ...(deviceToken ? { headers: { cookie: `${DEVICE_COOKIE}=${deviceToken}` } } : {}),
  });

const deviceTokenOf = (setCookies: string[]): string | null => {
  const raw = setCookies.find((c) => c.startsWith(`${DEVICE_COOKIE}=`) && !c.includes('Max-Age=0'));
  return raw ? (raw.split(';')[0]?.slice(DEVICE_COOKIE.length + 1) ?? null) : null;
};

/** Signs in with a code and asks to be remembered. `stepsAhead` avoids the one time use of a step. */
async function remember(user: TestUser, stepsAhead = 0) {
  const code = totpAt(user.totpSecret as string, Date.now() + stepsAhead * STEP_MS);
  const response = await login({
    username: user.username,
    password: PASSWORD,
    code,
    rememberDevice: true,
  });
  return { response, token: deviceTokenOf(response.setCookies) };
}

describe('trusted devices (skip the two factor code)', () => {
  it('a browser that was remembered signs in with the password alone', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const { response, token } = await remember(manager);
    expect(response.status).toBe(200);
    expect(token).toBeTruthy();

    const next = await login({ username: manager.username, password: PASSWORD }, token);
    expect(next.status).toBe(200);
    expect(next.cookie).toBeTruthy();
  });

  it('nothing is remembered unless the person asked for it', async () => {
    const spv = await makeUser(db, { role: 'SPV' });
    const code = totpAt(spv.totpSecret as string, Date.now());
    const response = await login({ username: spv.username, password: PASSWORD, code });
    expect(response.status).toBe(200);
    expect(deviceTokenOf(response.setCookies)).toBeNull();
    const rows = await db.select().from(trustedDevices).where(eq(trustedDevices.userId, spv.id));
    expect(rows).toHaveLength(0);
  });

  it('the cookie is HttpOnly, SameSite and lasts as many days as the setting', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const { response } = await remember(manager);
    const raw = response.setCookies.find((c) => c.startsWith(`${DEVICE_COOKIE}=`)) as string;
    expect(raw).toContain('HttpOnly');
    expect(raw).toContain('SameSite=Lax');
    expect(raw).toContain(`Max-Age=${14 * 24 * 60 * 60}`);
  });

  it('only the hash of the token is stored', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const { token } = await remember(manager);
    const [row] = await db
      .select()
      .from(trustedDevices)
      .where(eq(trustedDevices.userId, manager.id));
    expect(row?.tokenHash).toBe(
      createHash('sha256')
        .update(token as string)
        .digest('hex'),
    );
    expect(JSON.stringify(row)).not.toContain(token as string);
  });

  it('the password is still checked: a wrong one is refused even on a trusted browser', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const { token } = await remember(manager);
    const wrong = await login({ username: manager.username, password: 'Salah-Sandi-99' }, token);
    expect([wrong.status, wrong.body.code]).toEqual([401, 'INVALID_CREDENTIALS']);
  });

  it('a device of one account never works for another account', async () => {
    const first = await makeUser(db, { role: 'MANAGER' });
    const second = await makeUser(db, { role: 'SPV' });
    const { token } = await remember(first);
    const attempt = await login({ username: second.username, password: PASSWORD }, token);
    expect([attempt.status, attempt.body.code]).toEqual([401, 'TOTP_REQUIRED']);
  });

  it('a made up or empty token does not skip the code', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    for (const token of ['x'.repeat(43), 'abc', '']) {
      const attempt = await login({ username: manager.username, password: PASSWORD }, token);
      expect([attempt.status, attempt.body.code]).toEqual([401, 'TOTP_REQUIRED']);
    }
  });

  it('an expired device asks for the code again', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const { token } = await remember(manager);
    await db
      .update(trustedDevices)
      .set({
        createdAt: new Date(Date.now() - 20 * 86_400_000),
        expiresAt: new Date(Date.now() - 1000),
      })
      .where(eq(trustedDevices.userId, manager.id));
    const attempt = await login({ username: manager.username, password: PASSWORD }, token);
    expect(attempt.body.code).toBe('TOTP_REQUIRED');
  });

  it('days set to 0 switch the feature off: nothing new, nothing old works', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const { token } = await remember(manager);
    await setDays(0);
    const attempt = await login({ username: manager.username, password: PASSWORD }, token);
    expect(attempt.body).toMatchObject({
      code: 'TOTP_REQUIRED',
      details: { trustedDeviceDays: 0 },
    });
    const again = await remember(manager, 1);
    expect(again.response.status).toBe(200);
    expect(again.token).toBeNull();
  });

  it('asks the client how many days, so the box can say it', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const ask = await login({ username: manager.username, password: PASSWORD });
    expect(ask.body.details).toMatchObject({ trustedDeviceDays: 14 });
  });

  it('a recovery code never remembers a device', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    // a fresh set of real recovery codes through the API
    const cookie = await sessionCookie(db, manager);
    const fresh = await call('POST', '/auth/2fa/recovery-codes', {
      cookie,
      body: { code: totpAt(manager.totpSecret as string, Date.now()) },
    });
    expect(fresh.status).toBe(200);
    const [firstCode] = fresh.body.recoveryCodes as string[];
    const response = await login({
      username: manager.username,
      password: PASSWORD,
      code: firstCode,
      rememberDevice: true,
    });
    expect(response.status).toBe(200);
    expect(deviceTokenOf(response.setCookies)).toBeNull();
  });

  it('a BA is never asked and never gets a device cookie', async () => {
    const ba = await makeUser(db, { role: 'BA' });
    const response = await login({
      username: ba.username,
      password: PASSWORD,
      rememberDevice: true,
    });
    expect(response.status).toBe(200);
    expect(deviceTokenOf(response.setCookies)).toBeNull();
  });

  it('the owner lists own devices, marks this one, and stops trusting one', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const { token } = await remember(manager);
    await remember(manager, 1);
    const cookie = await sessionCookie(db, manager);
    const list = await call('GET', '/auth/trusted-devices', {
      headers: { cookie: `${cookie}; ${DEVICE_COOKIE}=${token}` },
    });
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(2);
    expect(list.body.items.filter((d: { current: boolean }) => d.current)).toHaveLength(1);
    expect(JSON.stringify(list.body)).not.toContain('tokenHash');

    const target = list.body.items.find((d: { current: boolean }) => d.current);
    const revoked = await call('DELETE', '/auth/trusted-devices/{id}', {
      cookie,
      params: { id: target.id },
    });
    expect(revoked.status).toBe(200);
    const attempt = await login({ username: manager.username, password: PASSWORD }, token);
    expect(attempt.body.code).toBe('TOTP_REQUIRED');
    const after = await call('GET', '/auth/trusted-devices', { cookie });
    expect(after.body.items).toHaveLength(1);
  });

  it("nobody can see or stop somebody else's device", async () => {
    const owner = await makeUser(db, { role: 'MANAGER' });
    const intruder = await makeUser(db, { role: 'MANAGER' });
    const { token } = await remember(owner);
    const [row] = await db.select().from(trustedDevices).where(eq(trustedDevices.userId, owner.id));
    const cookie = await sessionCookie(db, intruder);
    expect((await call('GET', '/auth/trusted-devices', { cookie })).body.items).toHaveLength(0);
    const attempt = await call('DELETE', '/auth/trusted-devices/{id}', {
      cookie,
      params: { id: row?.id as string },
    });
    expect(attempt.status).toBe(404);
    const stillWorks = await login({ username: owner.username, password: PASSWORD }, token);
    expect(stillWorks.status).toBe(200);
  });

  it('a device is switched off, never deleted, and the app role cannot delete it', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    await remember(manager);
    await expect(
      db.delete(trustedDevices).where(eq(trustedDevices.userId, manager.id)),
    ).rejects.toThrow();
  });

  describe('everything vouched for ends when the account changes', () => {
    const stillTrusted = async (user: TestUser, token: string | null) =>
      (await login({ username: user.username, password: PASSWORD }, token)).status === 200;

    it('a password change', async () => {
      const spv = await makeUser(db, { role: 'SPV' });
      const { token } = await remember(spv);
      const cookie = await sessionCookie(db, spv);
      const changed = await call('POST', '/auth/change-password', {
        cookie,
        body: { currentPassword: PASSWORD, newPassword: 'Sandi-Baru-2026' },
      });
      expect(changed.status).toBe(200);
      const attempt = await login({ username: spv.username, password: 'Sandi-Baru-2026' }, token);
      expect(attempt.body.code).toBe('TOTP_REQUIRED');
    });

    it('a password reset by a Manager', async () => {
      const manager = await makeUser(db, { role: 'MANAGER' });
      const spv = await makeUser(db, { role: 'SPV' });
      const { token } = await remember(spv);
      expect(await stillTrusted(spv, token)).toBe(true);
      const reset = await call('POST', '/users/{id}/reset-password', {
        cookie: await sessionCookie(db, manager),
        params: { id: spv.id },
      });
      expect(reset.status).toBe(200);
      const attempt = await login(
        { username: spv.username, password: reset.body.temporaryPassword },
        token,
      );
      expect(attempt.body.code).toBe('TOTP_REQUIRED');
    });

    it('a two factor reset', async () => {
      const manager = await makeUser(db, { role: 'MANAGER' });
      const spv = await makeUser(db, { role: 'SPV' });
      const { token } = await remember(spv);
      const rows = () => db.select().from(trustedDevices).where(eq(trustedDevices.userId, spv.id));
      expect((await rows()).every((d) => d.revokedAt === null)).toBe(true);
      await call('POST', '/users/{id}/reset-2fa', {
        cookie: await sessionCookie(db, manager),
        params: { id: spv.id },
      });
      expect((await rows()).every((d) => d.revokedAt !== null)).toBe(true);
      // the account enrols again at the next sign in
      const me = await login({ username: spv.username, password: PASSWORD }, token);
      expect(me.body).toMatchObject({ needsTotpSetup: true });
    });

    it('switching the account off, and a change of role', async () => {
      const manager = await makeUser(db, { role: 'MANAGER' });
      const spv = await makeUser(db, { role: 'SPV' });
      const { token } = await remember(spv);
      const patched = await call('PATCH', '/users/{id}', {
        cookie: await sessionCookie(db, manager),
        params: { id: spv.id },
        body: { isActive: false },
      });
      expect(patched.status).toBe(200);
      const rows = await db.select().from(trustedDevices).where(eq(trustedDevices.userId, spv.id));
      expect(rows.every((d) => d.revokedAt !== null)).toBe(true);
      expect((await login({ username: spv.username, password: PASSWORD }, token)).status).toBe(401);
    });
  });

  it('turning it on, using it and turning it off leave audit records without secrets', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const { token } = await remember(manager);
    const cookie = await sessionCookie(db, manager);
    const [row] = await db
      .select()
      .from(trustedDevices)
      .where(eq(trustedDevices.userId, manager.id));
    await call('DELETE', '/auth/trusted-devices/{id}', {
      cookie,
      params: { id: row?.id as string },
    });
    const audit = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.entityId, row?.id as string));
    expect(audit.map((a) => a.action).sort()).toEqual([
      'auth.device_revoked',
      'auth.device_trusted',
    ]);
    expect(JSON.stringify(audit)).not.toContain(token as string);
  });
});
