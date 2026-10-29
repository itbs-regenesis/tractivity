import { beforeAll, describe, expect, it } from 'vitest';
import { call, configureApi, makeUser, sessionCookie } from './api-helpers';
import { openConnections } from './helpers';

const { appDb: db } = openConnections();
beforeAll(configureApi);

const refused = (r: { status: number; body: { code?: string } | null }) =>
  r.status === 429 && r.body?.code === 'RATE_LIMITED';

describe('rate limits', () => {
  it('downloads are limited per user, with Retry-After and a message in Indonesian', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const cookie = await sessionCookie(db, manager);
    const get = () =>
      call('GET', '/exports/{kind}', {
        cookie,
        params: { kind: 'ranking-ba' },
        query: { from: '2026-03-01', to: '2026-03-31', format: 'csv' },
      });
    const answers = [];
    for (let i = 0; i < 10; i++) answers.push(await get());
    expect(answers.slice(0, 8).every((r) => r.status === 200)).toBe(true);
    const limited = answers[8];
    expect(limited && refused(limited)).toBe(true);
    expect(Number(limited?.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(limited?.body.message).toMatch(/Coba lagi dalam \d+ detik/);
    expect(limited?.body.details.retryAfterSeconds).toBeGreaterThan(0);

    // somebody else is not held back by this user's allowance
    const other = await sessionCookie(db, await makeUser(db, { role: 'MANAGER' }));
    const fine = await call('GET', '/exports/{kind}', {
      cookie: other,
      params: { kind: 'ranking-ba' },
      query: { from: '2026-03-01', to: '2026-03-31', format: 'csv' },
    });
    expect(fine.status).toBe(200);
  });

  it('uploads of a Guardian report are limited per user', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const cookie = await sessionCookie(db, manager);
    const answers = [];
    for (let i = 0; i < 8; i++) {
      answers.push(
        await call('POST', '/guardian/reports', {
          cookie,
          query: { month: '2026-03' },
          // not a file: refused for its type, but each try counts against the allowance
          body: 'x',
          headers: { 'x-file-name': 'a.exe', 'content-type': 'application/octet-stream' },
        }),
      );
    }
    expect(answers.slice(0, 6).some(refused)).toBe(false);
    expect(refused(answers[6] as (typeof answers)[number])).toBe(true);
  });

  it('calls without a session are limited per address, so guessing is slow', async () => {
    const ip = '203.0.113.99';
    const answers = [];
    for (let i = 0; i < 64; i++) {
      answers.push(await call('GET', '/auth/me', { headers: { 'x-forwarded-for': ip }, ip }));
    }
    expect(answers.slice(0, 60).every((r) => r.status === 401)).toBe(true);
    expect(answers.slice(60).every(refused)).toBe(true);

    // another address is unaffected
    const other = await call('GET', '/auth/me', {
      headers: { 'x-forwarded-for': '203.0.113.100' },
    });
    expect(other.status).toBe(401);
  });

  it('a signed in user is not slowed by the no-session allowance of a shared address', async () => {
    const user = await makeUser(db, { role: 'BA' });
    const cookie = await sessionCookie(db, user);
    const response = await call('GET', '/auth/me', {
      cookie,
      headers: { 'x-forwarded-for': '203.0.113.99' },
    });
    expect(response.status).toBe(200);
  });

  it('changes by one user are limited, and the answer says when to try again', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const cookie = await sessionCookie(db, manager);
    const answers = [];
    for (let i = 0; i < 125; i++) {
      answers.push(
        await call('DELETE', '/non-working/{id}', { cookie, params: { id: crypto.randomUUID() } }),
      );
    }
    expect(answers.slice(0, 120).every((r) => r.status === 404)).toBe(true);
    expect(answers.slice(120).every(refused)).toBe(true);
    expect(Number(answers[124]?.headers.get('retry-after'))).toBeGreaterThan(0);
  });
});
