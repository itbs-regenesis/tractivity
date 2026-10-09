import { beforeAll, describe, expect, it } from 'vitest';
import { call, configureApi, freshIp, makeUser, signIn } from './api-helpers';
import { openConnections } from './helpers';

const { appDb: db, appSql } = openConnections();
beforeAll(configureApi);

describe('CSRF protection', () => {
  it('rejects a write from a foreign origin even with a valid session, and changes nothing', async () => {
    const spv = await makeUser(db, { role: 'spv' });
    const cookie = await signIn(spv);
    const code = `CSRF${Date.now().toString(36).toUpperCase()}`.slice(0, 12);
    const response = await call('POST', '/outlets', {
      cookie,
      body: { code, name: 'Outlet Serangan', city: 'Jakarta' },
      headers: { origin: 'https://evil.example' },
    });
    expect([response.status, response.body.code]).toEqual([403, 'CSRF_REJECTED']);
    const rows = await appSql`select 1 from outlets where code = ${code}`;
    expect(rows).toHaveLength(0);
  });

  it('protects sign in too (login CSRF)', async () => {
    const user = await makeUser(db);
    const response = await call('POST', '/auth/login', {
      body: { username: user.username, password: user.password },
      headers: { origin: 'https://evil.example' },
    });
    expect(response.status).toBe(403);
    expect(response.cookie).toBeNull();
  });

  it('rejects a request that lacks the custom header, and one that lies about the host', async () => {
    const user = await makeUser(db);
    const body = { username: user.username, password: user.password };
    const noHeader = await call('POST', '/auth/login', {
      body,
      headers: { 'x-requested-with': 'XMLHttpRequest' },
    });
    expect(noHeader.body.code).toBe('CSRF_REJECTED');
    const wrongHost = await call('POST', '/auth/login', {
      body,
      headers: { host: 'evil.example' },
    });
    expect(wrongHost.body.code).toBe('CSRF_REJECTED');
  });

  it('does not restrict reads', async () => {
    const user = await makeUser(db);
    const cookie = await signIn(user);
    const response = await call('GET', '/auth/me', {
      cookie,
      headers: { origin: 'https://other.example' },
    });
    expect(response.status).toBe(200);
  });
});

describe('rate limiting of writes', () => {
  it('allows 120 writes a minute per user, then answers 429 with Retry-After; others are unaffected', async () => {
    const heavy = await makeUser(db, { role: 'spv' });
    const other = await makeUser(db, { role: 'spv' });
    const cookie = await signIn(heavy);
    const otherCookie = await signIn(other);

    const results: number[] = [];
    let limited: Awaited<ReturnType<typeof call>> | null = null;
    for (let i = 0; i < 130; i++) {
      const r = await call('POST', '/products/import', {
        cookie,
        body: { csv: 'sku_code,name\n', dryRun: true },
      });
      results.push(r.status);
      if (r.status === 429 && !limited) limited = r;
    }
    expect(results.filter((s) => s === 429).length).toBeGreaterThanOrEqual(8);
    expect(results.slice(0, 118).every((s) => s !== 429)).toBe(true); // sign in used 1 of the window for another key
    expect(limited?.body.code).toBe('RATE_LIMITED');
    expect(Number(limited?.headers.get('retry-after'))).toBeGreaterThan(0);

    const fine = await call('POST', '/products/import', {
      cookie: otherCookie,
      body: { csv: 'sku_code,name\n', dryRun: true },
    });
    expect(fine.status).not.toBe(429);
  });

  it('limits anonymous writes per address', async () => {
    const ip = freshIp();
    const statuses: number[] = [];
    for (let i = 0; i < 35; i++) {
      statuses.push(
        (
          await call('POST', '/auth/login', {
            body: { username: `nobody-${i}`, password: 'x' },
            ip,
          })
        ).status,
      );
    }
    expect(statuses.filter((s) => s === 429).length).toBeGreaterThan(0);
  });
});

describe('standard error body and headers', () => {
  it('always returns {code, message, details, requestId} in Indonesian and never caches', async () => {
    const response = await call('GET', '/auth/me');
    expect(Object.keys(response.body).sort()).toEqual(['code', 'details', 'message', 'requestId']);
    expect(response.body.message).toBe('Sesi kamu berakhir. Silakan masuk lagi.');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-request-id')).toBe(response.body.requestId);
  });

  it('keeps a well formed caller request id and replaces a hostile one', async () => {
    const kept = await call('GET', '/auth/me', { headers: { 'x-request-id': 'req-abcdef123456' } });
    expect(kept.body.requestId).toBe('req-abcdef123456');
    const replaced = await call('GET', '/auth/me', {
      headers: { 'x-request-id': 'bad id with spaces and ;;' },
    });
    expect(replaced.body.requestId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('turns bad input into VALIDATION_FAILED with the offending fields', async () => {
    const spv = await signIn(await makeUser(db, { role: 'spv' }));
    const invalidJson = await call('POST', '/outlets', { cookie: spv, body: '{not json' });
    expect([invalidJson.status, invalidJson.body.details.fields[0].message]).toEqual([
      400,
      'invalid_json',
    ]);

    const fields = await call('POST', '/outlets', {
      cookie: spv,
      body: { code: 'bad code', name: '', city: 'x' },
    });
    expect(fields.body.code).toBe('VALIDATION_FAILED');
    expect(fields.body.details.fields.map((f: { path: string }) => f.path).sort()).toEqual([
      'code',
      'name',
    ]);

    const queryBad = await call('GET', '/products', { cookie: spv, query: { limit: '9999' } });
    expect(queryBad.body.details.fields[0].path).toBe('limit');
    const cursorBad = await call('GET', '/products', {
      cookie: spv,
      query: { cursor: 'tampered' },
    });
    expect(cursorBad.body.details.fields[0].path).toBe('cursor');
  });

  it('treats a malformed path id as not found, and rejects an oversized body', async () => {
    const spv = await signIn(await makeUser(db, { role: 'spv' }));
    expect(
      (
        await call('PATCH', '/outlets/{id}', {
          cookie: spv,
          params: { id: 'not-a-uuid' },
          body: { name: 'x' },
        })
      ).status,
    ).toBe(404);
    const huge = await call('POST', '/products/import', {
      cookie: spv,
      body: JSON.stringify({ csv: 'a'.repeat(1_600_000), dryRun: true }),
    });
    expect(huge.status).toBe(400);
  });
});
