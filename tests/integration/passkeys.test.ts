import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { auditLog, passkeys, sessions, webauthnChallenges } from '../../src/server/db/schema';
import { call, configureApi, makeUser, PASSWORD, sessionCookie } from './api-helpers';
import { openConnections } from './helpers';
import { createVirtualAuthenticator } from './virtual-authenticator';

const ORIGIN = 'https://app.test';
const RP_ID = 'app.test';
const { appDb: db } = openConnections();

beforeAll(() => {
  configureApi();
  // passkeys need https: the server reads its address from APP_URL (set before the first request)
  process.env.APP_URL = ORIGIN;
});

const asOrigin = { origin: ORIGIN, host: 'app.test' };

/** Registers a fresh virtual device for a signed in person. */
async function enroll(role: 'BA' | 'MANAGER' | 'SUPERADMIN' = 'BA', label = 'Tablet toko') {
  const user = await makeUser(db, { role });
  const cookie = await sessionCookie(db, user);
  const device = createVirtualAuthenticator(ORIGIN, RP_ID);
  const options = await call('POST', '/auth/passkeys/register/options', {
    cookie,
    headers: asOrigin,
  });
  expect(options.status).toBe(200);
  const created = await call('POST', '/auth/passkeys/register', {
    cookie,
    headers: asOrigin,
    body: { response: device.register(options.body), label },
  });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  return { user, cookie, device, passkeyId: created.body.id as string };
}

async function passkeyLogin(
  device: ReturnType<typeof createVirtualAuthenticator>,
  overrides: Parameters<ReturnType<typeof createVirtualAuthenticator>['assert']>[1] = {},
) {
  const options = await call('POST', '/auth/passkeys/login/options', { headers: asOrigin });
  expect(options.status).toBe(200);
  return {
    options,
    result: await call('POST', '/auth/passkeys/login', {
      headers: asOrigin,
      body: { response: device.assert(options.body, overrides) },
    }),
  };
}

describe('registering a device', () => {
  it('stores only the public key, lists the device and writes an audit entry', async () => {
    const { user, cookie, passkeyId } = await enroll('BA', 'Tablet toko Bogor');
    const [row] = await db.select().from(passkeys).where(eq(passkeys.id, passkeyId));
    expect(row).toMatchObject({ userId: user.id, deviceLabel: 'Tablet toko Bogor', counter: 0 });
    expect(row?.revokedAt).toBeNull();
    // a public key (COSE, base64url), never a private key
    expect(row?.publicKey.length).toBeGreaterThan(40);

    const list = await call('GET', '/auth/passkeys', { cookie });
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({ id: passkeyId, deviceLabel: 'Tablet toko Bogor' });

    const audit = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entityId, passkeyId), eq(auditLog.action, 'passkey.registered')));
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit[0]?.after)).not.toContain(row?.publicKey ?? 'x');
  });

  it('needs a signed in person, and a person only ever sees their own devices', async () => {
    expect(
      (await call('POST', '/auth/passkeys/register/options', { headers: asOrigin })).status,
    ).toBe(401);
    const a = await enroll();
    const b = await makeUser(db, { role: 'BA' });
    const list = await call('GET', '/auth/passkeys', { cookie: await sessionCookie(db, b) });
    expect(list.body.items).toHaveLength(0);
    const revokeOther = await call('DELETE', '/auth/passkeys/{id}', {
      cookie: await sessionCookie(db, b),
      params: { id: a.passkeyId },
      headers: asOrigin,
    });
    expect(revokeOther.status).toBe(404);
  });

  it('refuses a registration with a wrong origin, a used challenge or a short label', async () => {
    const user = await makeUser(db, { role: 'BA' });
    const cookie = await sessionCookie(db, user);
    const device = createVirtualAuthenticator(ORIGIN, RP_ID);
    const options = await call('POST', '/auth/passkeys/register/options', {
      cookie,
      headers: asOrigin,
    });

    const wrongOrigin = await call('POST', '/auth/passkeys/register', {
      cookie,
      headers: asOrigin,
      body: {
        response: device.register(options.body, { origin: 'https://evil.test' }),
        label: 'Ok ok',
      },
    });
    expect(wrongOrigin.status).toBe(401);
    expect(wrongOrigin.body.code).toBe('PASSKEY_INVALID');

    // the challenge was used up by the failed attempt: the same one cannot be tried again
    const again = await call('POST', '/auth/passkeys/register', {
      cookie,
      headers: asOrigin,
      body: { response: device.register(options.body), label: 'Ok ok' },
    });
    expect([again.status, again.body.code]).toEqual([401, 'PASSKEY_INVALID']);

    const fresh = await call('POST', '/auth/passkeys/register/options', {
      cookie,
      headers: asOrigin,
    });
    const shortLabel = await call('POST', '/auth/passkeys/register', {
      cookie,
      headers: asOrigin,
      body: { response: device.register(fresh.body), label: 'a' },
    });
    expect(shortLabel.status).toBe(400);
  });

  it('refuses a challenge that has expired', async () => {
    const user = await makeUser(db, { role: 'BA' });
    const cookie = await sessionCookie(db, user);
    const device = createVirtualAuthenticator(ORIGIN, RP_ID);
    const options = await call('POST', '/auth/passkeys/register/options', {
      cookie,
      headers: asOrigin,
    });
    await db
      .update(webauthnChallenges)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(webauthnChallenges.challenge, options.body.challenge));
    const late = await call('POST', '/auth/passkeys/register', {
      cookie,
      headers: asOrigin,
      body: { response: device.register(options.body), label: 'Terlambat' },
    });
    expect(late.body.code).toBe('PASSKEY_INVALID');
  });

  it('fails closed when the browser is on another address than APP_URL', async () => {
    const user = await makeUser(db, { role: 'BA' });
    const cookie = await sessionCookie(db, user);
    const res = await call('POST', '/auth/passkeys/register/options', {
      cookie,
      headers: { ...asOrigin, origin: 'https://other.test' },
    });
    // the CSRF guard refuses a foreign origin before the passkey code is even reached
    expect([403, 409]).toContain(res.status);
  });
});

describe('signing in with a fingerprint or face', () => {
  it('opens a session like the password does, records the use and moves the counter', async () => {
    const { user, device, passkeyId } = await enroll('MANAGER');
    const { result } = await passkeyLogin(device);
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    expect(result.body).toMatchObject({ id: user.id, username: user.username, role: 'MANAGER' });
    expect(result.cookie).toMatch(/^tractivity_session=/);
    // a session cookie: no Max-Age and no Expires
    const set = result.setCookies.find((c) => c.startsWith('tractivity_session='));
    expect(set).not.toMatch(/Max-Age|Expires/i);

    const me = await call('GET', '/auth/me', { cookie: result.cookie });
    expect(me.body.id).toBe(user.id);

    const [row] = await db.select().from(passkeys).where(eq(passkeys.id, passkeyId));
    expect(row?.counter).toBe(1);
    expect(row?.lastUsedAt).not.toBeNull();
    const audit = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.actorUserId, user.id), eq(auditLog.action, 'auth.passkey_login')));
    expect(audit).toHaveLength(1);
  });

  it('a challenge works once: replaying the same answer is refused', async () => {
    const { device } = await enroll();
    const options = await call('POST', '/auth/passkeys/login/options', { headers: asOrigin });
    const response = device.assert(options.body);
    const first = await call('POST', '/auth/passkeys/login', {
      headers: asOrigin,
      body: { response },
    });
    expect(first.status).toBe(200);
    const replay = await call('POST', '/auth/passkeys/login', {
      headers: asOrigin,
      body: { response },
    });
    expect([replay.status, replay.body.code]).toEqual([401, 'PASSKEY_INVALID']);
  });

  it('a counter that does not grow is refused as a possible clone', async () => {
    const { device } = await enroll();
    expect((await passkeyLogin(device)).result.status).toBe(200);
    expect((await passkeyLogin(device)).result.status).toBe(200);
    device.setCounter(0); // the next assertion reports 1 again, which is not above the stored 2
    const stale = await passkeyLogin(device);
    expect([stale.result.status, stale.result.body.code]).toEqual([401, 'PASSKEY_INVALID']);
  });

  it('refuses an assertion made without the fingerprint or face check (no user verification)', async () => {
    const { device } = await enroll();
    const res = await passkeyLogin(device, { userVerified: false });
    expect([res.result.status, res.result.body.code]).toEqual([401, 'PASSKEY_INVALID']);
  });

  it('refuses an unknown device and a wrong origin with the same answer', async () => {
    const stranger = createVirtualAuthenticator(ORIGIN, RP_ID);
    const unknown = await passkeyLogin(stranger);
    expect([unknown.result.status, unknown.result.body.code]).toEqual([401, 'PASSKEY_INVALID']);

    const { device } = await enroll();
    const wrong = await passkeyLogin(device, { origin: 'https://evil.test' });
    expect([wrong.result.status, wrong.result.body.code]).toEqual([401, 'PASSKEY_INVALID']);
    const failures = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, 'auth.passkey_failed'));
    expect(failures.length).toBeGreaterThanOrEqual(2);
  });

  it('a revoked device, and a deactivated account, can no longer sign in', async () => {
    const one = await enroll();
    const revoke = await call('DELETE', '/auth/passkeys/{id}', {
      cookie: one.cookie,
      params: { id: one.passkeyId },
      headers: asOrigin,
    });
    expect(revoke.status).toBe(200);
    expect((await passkeyLogin(one.device)).result.body.code).toBe('PASSKEY_INVALID');
    const audit = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entityId, one.passkeyId), eq(auditLog.action, 'passkey.revoked')));
    expect(audit).toHaveLength(1);

    const two = await enroll();
    await db.execute(
      (await import('drizzle-orm'))
        .sql`update users set is_active = false where id = ${two.user.id}`,
    );
    expect((await passkeyLogin(two.device)).result.body.code).toBe('PASSKEY_INVALID');
  });
});

describe("revoking all of a person's devices", () => {
  it('a Superadmin can, with a reason; a Manager, an SPV and a DA cannot', async () => {
    const target = await enroll('BA');
    await enroll('BA'); // someone else's device stays untouched
    for (const role of ['MANAGER', 'SPV', 'BA'] as const) {
      const denied = await call('POST', '/users/{id}/revoke-passkeys', {
        cookie: await sessionCookie(db, await makeUser(db, { role })),
        params: { id: target.user.id },
        body: { reason: 'Ponsel hilang' },
        headers: asOrigin,
      });
      expect(denied.status).toBe(403);
    }
    const admin = await sessionCookie(db, await makeUser(db, { role: 'SUPERADMIN' }));
    const noReason = await call('POST', '/users/{id}/revoke-passkeys', {
      cookie: admin,
      params: { id: target.user.id },
      body: {},
      headers: asOrigin,
    });
    expect(noReason.status).toBe(400);
    const done = await call('POST', '/users/{id}/revoke-passkeys', {
      cookie: admin,
      params: { id: target.user.id },
      body: { reason: 'Ponsel hilang' },
      headers: asOrigin,
    });
    expect(done.body).toEqual({ revoked: 1 });
    expect((await passkeyLogin(target.device)).result.body.code).toBe('PASSKEY_INVALID');
    // the lost phone is also signed out
    expect((await call('GET', '/auth/me', { cookie: target.cookie })).status).toBe(401);
    const audit = await db
      .select()
      .from(auditLog)
      .where(
        and(eq(auditLog.entityId, target.user.id), eq(auditLog.action, 'passkey.revoked_all')),
      );
    expect(audit[0]?.reason).toBe('Ponsel hilang');
  });

  it('a password reset by a Manager revokes the passkeys; a password change by the person does not', async () => {
    const owner = await enroll('BA');
    const changed = await call('POST', '/auth/change-password', {
      cookie: owner.cookie,
      headers: asOrigin,
      body: { currentPassword: PASSWORD, newPassword: 'Sandi-Baru-Panjang-2026' },
    });
    expect(changed.status).toBe(200);
    expect((await passkeyLogin(owner.device)).result.status).toBe(200); // still works

    const manager = await sessionCookie(db, await makeUser(db, { role: 'MANAGER' }));
    const reset = await call('POST', '/users/{id}/reset-password', {
      cookie: manager,
      params: { id: owner.user.id },
      headers: asOrigin,
    });
    expect(reset.status).toBe(200);
    expect((await passkeyLogin(owner.device)).result.body.code).toBe('PASSKEY_INVALID');
    const live = await db.select().from(sessions).where(eq(sessions.userId, owner.user.id));
    expect(live.every((s) => s.revokedAt !== null)).toBe(true);
  });
});
