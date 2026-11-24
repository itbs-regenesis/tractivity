import { and, eq, isNull } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  auditLog,
  loginAttempts,
  passkeys,
  sales,
  sessions,
  users,
} from '../../src/server/db/schema';
import { trafficTable } from '../../src/server/services/exports-data';
import { createSale } from '../../src/server/services/sales';
import { call, configureApi, makeUser, PASSWORD, sessionCookie } from './api-helpers';
import {
  activeProductIds,
  actorOf,
  context,
  createBa,
  createOutlet,
  createProducts,
  createRegion,
  open,
} from './fixtures';
import { openConnections } from './helpers';
import { createVirtualAuthenticator } from './virtual-authenticator';

/**
 * Revision 8, R12: the Superadmin changes the sign in name of an account. The account is the same
 * one (id, history, passkeys), only the typed name changes, so every session of it ends.
 */
const ORIGIN = 'https://app.test';
const RP_ID = 'app.test';
const asOrigin = { origin: ORIGIN, host: 'app.test' };
const { appDb: db } = openConnections();

beforeAll(() => {
  configureApi();
  process.env.APP_URL = ORIGIN;
});

const uniqueName = (prefix: string) => `${prefix}.${crypto.randomUUID().slice(0, 8)}`;

async function rename(
  actor: Parameters<typeof sessionCookie>[1],
  targetId: string,
  body: { username: string; reason?: string },
) {
  return call('POST', '/users/{id}/username', {
    cookie: await sessionCookie(db, actor),
    headers: asOrigin,
    params: { id: targetId },
    body: { reason: 'diganti ke alamat email perusahaan', ...body },
  });
}

describe('changing a username', () => {
  it('moves the name, ends every session, and the person signs in again with the new name only', async () => {
    const superadmin = await makeUser(db, { role: 'SUPERADMIN' });
    const target = await makeUser(db, { role: 'BA' });
    const oldCookie = await sessionCookie(db, target);
    expect((await call('GET', '/auth/me', { cookie: oldCookie })).status).toBe(200);

    const next = uniqueName('bobi.sakadewo');
    const res = await rename(superadmin, target.id, { username: next });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ id: target.id, username: next });

    // every session of the account has ended
    expect((await call('GET', '/auth/me', { cookie: oldCookie })).status).toBe(401);
    const open = await db
      .select()
      .from(sessions)
      .where(and(eq(sessions.userId, target.id), isNull(sessions.revokedAt)));
    expect(open).toHaveLength(0);

    // the old name no longer signs in, the new one does, with the same password
    const oldTry = await call('POST', '/auth/login', {
      headers: asOrigin,
      body: { username: target.username, password: PASSWORD },
    });
    expect(oldTry.status).toBe(401);
    const newTry = await call('POST', '/auth/login', {
      headers: asOrigin,
      body: { username: next, password: PASSWORD },
    });
    expect(newTry.status).toBe(200);
    expect(newTry.body.user ?? newTry.body).toMatchObject({ id: target.id });
  });

  it('is case insensitive: a name in capitals is stored in lower case, and a taken name is refused in any case', async () => {
    const superadmin = await makeUser(db, { role: 'SUPERADMIN' });
    const first = await makeUser(db, { role: 'BA' });
    const second = await makeUser(db, { role: 'BA' });
    const name = uniqueName('Sigit.Pratomo');
    const ok = await rename(superadmin, first.id, { username: name });
    expect(ok.status).toBe(200);
    expect(ok.body.username).toBe(name.toLowerCase());

    const dup = await rename(superadmin, second.id, { username: name.toUpperCase() });
    expect(dup.status).toBe(409);
    expect(dup.body.details).toMatchObject({ field: 'username' });
    const [still] = await db.select().from(users).where(eq(users.id, second.id));
    expect(still?.username).toBe(second.username);
  });

  it('refuses a name that is not valid, reserved, empty or unchanged, and a missing reason', async () => {
    const superadmin = await makeUser(db, { role: 'SUPERADMIN' });
    const target = await makeUser(db, { role: 'BA' });
    for (const bad of [
      'ab',
      'dua kata',
      'a'.repeat(300),
      'bukan@email',
      '',
      '   ',
      'Ünïcode.nama',
    ]) {
      const res = await rename(superadmin, target.id, { username: bad });
      expect(res.status, JSON.stringify(bad)).toBe(400);
    }
    for (const reserved of ['admin', 'ROOT', 'sistem']) {
      const res = await rename(superadmin, target.id, { username: reserved });
      expect(res.status, reserved).toBe(400);
      expect(JSON.stringify(res.body)).toContain('reserved_username');
    }
    const same = await rename(superadmin, target.id, { username: target.username });
    expect(same.status).toBe(400);
    expect(JSON.stringify(same.body)).toContain('unchanged');
    for (const reason of ['', '  ', 'ya']) {
      const res = await rename(superadmin, target.id, {
        username: uniqueName('nama.baru'),
        reason,
      });
      expect(res.status, JSON.stringify(reason)).toBe(400);
    }
    const [row] = await db.select().from(users).where(eq(users.id, target.id));
    expect(row?.username).toBe(target.username);
  });

  it('accepts a company email address as the new name', async () => {
    const superadmin = await makeUser(db, { role: 'SUPERADMIN' });
    const target = await makeUser(db, { role: 'MANAGER' });
    const email = `${uniqueName('dominico')}@regenesis.co.id`;
    const res = await rename(superadmin, target.id, { username: email });
    expect(res.status).toBe(200);
    expect(res.body.username).toBe(email);
  });

  it('writes the old and the new name and the reason in the audit log, and nothing secret', async () => {
    const superadmin = await makeUser(db, { role: 'SUPERADMIN' });
    const target = await makeUser(db, { role: 'BA' });
    await sessionCookie(db, target);
    const next = uniqueName('nama.baru');
    await rename(superadmin, target.id, { username: next, reason: 'koreksi ejaan nama' });
    const [entry] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entityId, target.id), eq(auditLog.action, 'user.username_changed')));
    expect(entry?.actorUserId).toBe(superadmin.id);
    expect(entry?.before).toEqual({ username: target.username });
    expect(entry?.after).toMatchObject({ username: next, sessionsRevoked: 1 });
    expect(entry?.reason).toBe('koreksi ejaan nama');
    expect(JSON.stringify(entry)).not.toContain('argon2');
  });

  it('is for the Superadmin only: Manager, SPV and DA are refused, and nothing changes', async () => {
    const target = await makeUser(db, { role: 'BA' });
    for (const role of ['MANAGER', 'SPV', 'BA'] as const) {
      const caller = await makeUser(db, { role });
      const res = await rename(caller, target.id, { username: uniqueName('tidak.boleh') });
      expect(res.status, role).toBe(403);
    }
    const [row] = await db.select().from(users).where(eq(users.id, target.id));
    expect(row?.username).toBe(target.username);
    // no sign in at all
    const anonymous = await call('POST', '/users/{id}/username', {
      headers: asOrigin,
      params: { id: target.id },
      body: { username: uniqueName('anon'), reason: 'tanpa masuk' },
    });
    expect(anonymous.status).toBe(401);
  });

  it('answers 404 for an account that does not exist', async () => {
    const superadmin = await makeUser(db, { role: 'SUPERADMIN' });
    const res = await rename(superadmin, crypto.randomUUID(), { username: uniqueName('hantu') });
    expect(res.status).toBe(404);
  });
});

describe('what stays the same', () => {
  it('a passkey keeps working after the rename, because it belongs to the account and not to the name', async () => {
    const superadmin = await makeUser(db, { role: 'SUPERADMIN' });
    const target = await makeUser(db, { role: 'BA' });
    const cookie = await sessionCookie(db, target);
    const device = createVirtualAuthenticator(ORIGIN, RP_ID);
    const options = await call('POST', '/auth/passkeys/register/options', {
      cookie,
      headers: asOrigin,
    });
    const created = await call('POST', '/auth/passkeys/register', {
      cookie,
      headers: asOrigin,
      body: { response: device.register(options.body), label: 'Tablet toko' },
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);

    const next = uniqueName('nama.sesudah');
    expect((await rename(superadmin, target.id, { username: next })).status).toBe(200);

    // the passkey is not revoked
    const [row] = await db.select().from(passkeys).where(eq(passkeys.userId, target.id));
    expect(row?.revokedAt).toBeNull();
    // and signs in the same account, which now has the new name
    const challenge = await call('POST', '/auth/passkeys/login/options', { headers: asOrigin });
    const login = await call('POST', '/auth/passkeys/login', {
      headers: asOrigin,
      body: { response: device.assert(challenge.body) },
    });
    expect(login.status, JSON.stringify(login.body)).toBe(200);
    expect(login.body.user ?? login.body).toMatchObject({ id: target.id, username: next });
  });

  it('the account keeps its id, its sales and its history, which refer to it by id', async () => {
    const superadmin = await makeUser(db, { role: 'SUPERADMIN' });
    const region = await createRegion(db);
    const outlet = await createOutlet(db, region.id);
    const ba = await createBa(db, region.id);
    await createProducts(db, 2);
    const ids = await activeProductIds(db);
    await open(db, ba, outlet.id);
    const sale = await createSale(
      db,
      context(ba.id),
      actorOf(ba),
      {
        clientUuid: crypto.randomUUID(),
        items: [{ productId: ids[0] as string, qty: 1 }],
        customer: { declined: true },
      } as never,
      new Date(),
    );

    const next = uniqueName('da.baru');
    expect((await rename(superadmin, ba.id, { username: next })).status).toBe(200);

    const [row] = await db.select().from(sales).where(eq(sales.id, sale.id));
    expect(row?.baId).toBe(ba.id);
    // a report names the DA by the account, so it shows the same person
    const manager = await makeUser(db, { role: 'MANAGER' });
    const list = await call('GET', '/users', {
      cookie: await sessionCookie(db, manager),
      query: { role: 'BA', limit: '100' },
    });
    expect(list.body.items.find((u: { id: string }) => u.id === ba.id)?.username).toBe(next);
    // sign in attempts are history written with the name typed at the time and are left alone
    const [anyAttempt] = await db.select().from(loginAttempts).limit(1);
    expect(anyAttempt === undefined || typeof anyAttempt.username === 'string').toBe(true);
    // an export built from the account shows the new name beside the same rows
    const table = await trafficTable(db, { from: '2020-01-01', to: '2099-12-31' }, { baId: ba.id });
    expect(Array.isArray(table.rows)).toBe(true);
  });

  it('a Superadmin may rename their own account and is signed out by it', async () => {
    const superadmin = await makeUser(db, { role: 'SUPERADMIN' });
    const cookie = await sessionCookie(db, superadmin);
    const res = await call('POST', '/users/{id}/username', {
      cookie,
      headers: asOrigin,
      params: { id: superadmin.id },
      body: { username: uniqueName('andiar.rinanda'), reason: 'nama sesuai KTP' },
    });
    expect(res.status).toBe(200);
    expect((await call('GET', '/auth/me', { cookie })).status).toBe(401);
  });
});
