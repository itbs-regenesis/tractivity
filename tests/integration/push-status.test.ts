import { eq } from 'drizzle-orm';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { generateVAPIDKeys } from 'web-push';
import { resetConfig } from '../../src/server/config';
import { newId } from '../../src/server/db/ids';
import { pushSubscriptions } from '../../src/server/db/schema';
import {
  createWebPushSender,
  pushStatus,
  type Sender,
  sendTest,
  testReasonOf,
} from '../../src/server/services/notifications';
import { call, configureApi, makeUser, sessionCookie } from './api-helpers';
import { createBa, createRegion } from './fixtures';
import { openConnections } from './helpers';

/**
 * Revision 8, R10: push must tell the truth. Every way the keys can be missing or wrong has its own
 * status, the test button says exactly why a message did not arrive, and the Superadmin sees the
 * state of the whole chain. Nothing here reaches a push service: the sender is a fake.
 */
const { appDb: db } = openConnections();
// the real pair of this run, written by configureApi; each test puts it back when it is done
const saved: { pub?: string | undefined; priv?: string | undefined; job?: string | undefined } = {};
beforeAll(() => {
  configureApi();
  saved.pub = process.env.VAPID_PUBLIC_KEY;
  saved.priv = process.env.VAPID_PRIVATE_KEY;
  saved.job = process.env.NOTIFY_JOB;
});
function setKeys(publicKey: string | undefined, privateKey: string | undefined) {
  if (publicKey === undefined) delete process.env.VAPID_PUBLIC_KEY;
  else process.env.VAPID_PUBLIC_KEY = publicKey;
  if (privateKey === undefined) delete process.env.VAPID_PRIVATE_KEY;
  else process.env.VAPID_PRIVATE_KEY = privateKey;
  resetConfig();
}
afterEach(() => {
  setKeys(saved.pub, saved.priv);
  if (saved.job === undefined) delete process.env.NOTIFY_JOB;
  else process.env.NOTIFY_JOB = saved.job;
  resetConfig();
});

async function deviceOf(userId: string) {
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

const failing =
  (statusCode?: number): Sender =>
  async () => {
    throw Object.assign(new Error('refused'), statusCode === undefined ? {} : { statusCode });
  };

describe('the status of the keys', () => {
  it('is ON for a real pair', () => {
    expect(pushStatus()).toEqual({ state: 'ON', reason: null, jobEnabled: true });
  });

  it('is OFF with no keys, BROKEN with a wrong one, and says which', () => {
    setKeys(undefined, undefined);
    expect(pushStatus()).toMatchObject({ state: 'OFF', reason: 'NO_KEYS' });
    const a = generateVAPIDKeys();
    const b = generateVAPIDKeys();
    setKeys(a.publicKey, undefined);
    expect(pushStatus()).toMatchObject({ state: 'BROKEN', reason: 'ONE_KEY_MISSING' });
    setKeys(a.publicKey, b.privateKey);
    expect(pushStatus()).toMatchObject({ state: 'BROKEN', reason: 'KEYS_DO_NOT_MATCH' });
    setKeys(`${'x'.repeat(86)}`, a.privateKey);
    expect(pushStatus()).toMatchObject({ state: 'BROKEN', reason: 'BAD_PUBLIC_KEY' });
  });

  it('says when the minute by minute job is switched off', () => {
    process.env.NOTIFY_JOB = 'off';
    resetConfig();
    expect(pushStatus().jobEnabled).toBe(false);
  });

  it('builds no sender from keys that are wrong, instead of failing every minute', async () => {
    const a = generateVAPIDKeys();
    const b = generateVAPIDKeys();
    setKeys(a.publicKey, b.privateKey);
    expect(await createWebPushSender()).toBeNull();
    setKeys(a.publicKey, a.privateKey);
    expect(await createWebPushSender()).not.toBeNull();
  });
});

describe('what the API tells a person and the Superadmin', () => {
  it('hands out the public key only when the pair is right, and refuses a subscription otherwise', async () => {
    const region = await createRegion(db);
    const ba = await createBa(db, region.id);
    const cookie = await sessionCookie(db, ba);
    const good = await call('GET', '/notifications', { cookie });
    expect(good.body).toMatchObject({ configured: true, status: { state: 'ON' } });
    expect(good.body.publicKey).toBeTruthy();

    const a = generateVAPIDKeys();
    const b = generateVAPIDKeys();
    setKeys(a.publicKey, b.privateKey);
    const broken = await call('GET', '/notifications', { cookie });
    expect(broken.body).toMatchObject({
      configured: false,
      publicKey: null,
      status: { state: 'BROKEN', reason: 'KEYS_DO_NOT_MATCH' },
    });
    const subscribe = await call('POST', '/notifications/subscriptions', {
      cookie,
      body: {
        endpoint: 'https://push.example.test/x',
        keys: { p256dh: 'q'.repeat(40), auth: 'b'.repeat(16) },
      },
    });
    expect(subscribe.status).toBe(409);
    expect(subscribe.body.code).toBe('NOTIFICATIONS_OFF');
  });

  it('answers the test button with the reason when push is off', async () => {
    const region = await createRegion(db);
    const ba = await createBa(db, region.id);
    setKeys(undefined, undefined);
    const res = await call('POST', '/notifications/test', { cookie: await sessionCookie(db, ba) });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('NOTIFICATIONS_OFF');
    expect(res.body.details).toMatchObject({ reason: 'NO_KEYS' });
  });

  it('shows the Superadmin the whole chain, and nobody else', async () => {
    const region = await createRegion(db);
    const ba = await createBa(db, region.id);
    await deviceOf(ba.id);
    const superadmin = await makeUser(db, { role: 'SUPERADMIN' });
    const info = await call('GET', '/system/info', { cookie: await sessionCookie(db, superadmin) });
    expect(info.status).toBe(200);
    expect(info.body.push.status).toMatchObject({ state: 'ON', jobEnabled: true });
    expect(info.body.push.devices).toBeGreaterThanOrEqual(1);
    expect(info.body.push.people).toBeGreaterThanOrEqual(1);
    expect(info.body.push.job).toHaveProperty('lastRunAt');
    const spv = await makeUser(db, { role: 'SPV' });
    expect(
      (await call('GET', '/system/info', { cookie: await sessionCookie(db, spv) })).status,
    ).toBe(403);
  });
});

describe('the test button says exactly what went wrong', () => {
  async function ask(sender: Sender) {
    const region = await createRegion(db);
    const ba = await createBa(db, region.id);
    const endpoint = await deviceOf(ba.id);
    const result = await sendTest(db, sender, ba.id, new Date());
    const left = await db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, endpoint));
    return { result, deviceLeft: left.length === 1 };
  }

  it('OK when the device accepts', async () => {
    const { result } = await ask(async () => undefined);
    expect(result).toMatchObject({ sent: 1, devices: 1, reason: 'OK', removed: 0 });
  });

  it('NO_DEVICES when the person has none', async () => {
    const region = await createRegion(db);
    const ba = await createBa(db, region.id);
    expect(await sendTest(db, async () => undefined, ba.id, new Date())).toMatchObject({
      sent: 0,
      devices: 0,
      reason: 'NO_DEVICES',
    });
  });

  it('DEVICE_GONE on 410 and 404, and the device is removed', async () => {
    for (const code of [410, 404]) {
      const { result, deviceLeft } = await ask(failing(code));
      expect(result).toMatchObject({ sent: 0, reason: 'DEVICE_GONE', status: code, removed: 1 });
      expect(deviceLeft).toBe(false);
    }
  });

  it('KEYS_REFUSED on 401 and 403, and the device is kept', async () => {
    for (const code of [401, 403]) {
      const { result, deviceLeft } = await ask(failing(code));
      expect(result).toMatchObject({ reason: 'KEYS_REFUSED', status: code, removed: 0 });
      expect(deviceLeft).toBe(true);
    }
  });

  it('BAD_REQUEST, RATE_LIMITED, PUSH_SERVICE_ERROR and UNREACHABLE each have their own words', async () => {
    expect((await ask(failing(400))).result.reason).toBe('BAD_REQUEST');
    expect((await ask(failing(413))).result.reason).toBe('BAD_REQUEST');
    expect((await ask(failing(429))).result.reason).toBe('RATE_LIMITED');
    expect((await ask(failing(503))).result.reason).toBe('PUSH_SERVICE_ERROR');
    // no status at all: the server could not even reach the push service
    expect((await ask(failing(undefined))).result).toMatchObject({
      reason: 'UNREACHABLE',
      status: null,
    });
  });

  it('maps every attempt the same way outside the button', () => {
    expect(testReasonOf({ ok: false, status: 302, removed: false })).toBe('FAILED');
    expect(testReasonOf({ ok: true, status: null, removed: false })).toBe('OK');
  });
});
