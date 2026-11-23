import { beforeAll, describe, expect, it, vi } from 'vitest';
import { AppError, isAppError } from '@/domain/errors';
import { checkPassword } from '@/domain/password';
import { generateTemporaryPassword, hashPassword, verifyPassword } from '@/server/auth/passwords';
import {
  clearedSessionCookie,
  hashToken,
  newToken,
  readSessionToken,
  SESSION_COOKIE,
  sessionCookie,
} from '@/server/auth/sessions';
import { errorResponse } from '@/server/http/api';
import { CSRF_HEADER, CSRF_HEADER_VALUE, csrfOk } from '@/server/http/csrf';
import { decodeCursor, encodeCursor } from '@/server/http/cursor';
import { RateLimiter } from '@/server/http/rate-limit';

const APP = 'https://sales.example.test';
const req = (method: string, headers: Record<string, string>) => ({
  method,
  headers: new Headers(headers),
});
const good = { origin: APP, host: 'sales.example.test', [CSRF_HEADER]: CSRF_HEADER_VALUE };

describe('csrfOk', () => {
  it('lets safe methods through without any header', () => {
    for (const method of ['GET', 'HEAD', 'OPTIONS'])
      expect(csrfOk(req(method, {}), APP)).toBe(true);
  });

  it('accepts a same origin write with the custom header', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'])
      expect(csrfOk(req(method, good), APP)).toBe(true);
  });

  it('rejects a write with a missing or foreign origin, a wrong host, or no custom header', () => {
    const { origin: _o, ...noOrigin } = good;
    const { [CSRF_HEADER]: _h, ...noHeader } = good;
    expect(csrfOk(req('POST', noOrigin), APP)).toBe(false);
    expect(csrfOk(req('POST', { ...good, origin: 'https://evil.example' }), APP)).toBe(false);
    expect(csrfOk(req('POST', { ...good, origin: 'http://sales.example.test' }), APP)).toBe(false); // scheme matters
    expect(csrfOk(req('POST', { ...good, host: 'evil.example' }), APP)).toBe(false);
    expect(csrfOk(req('POST', noHeader), APP)).toBe(false);
    expect(csrfOk(req('POST', { ...good, [CSRF_HEADER]: 'XMLHttpRequest' }), APP)).toBe(false);
    expect(csrfOk(req('DELETE', { ...good, origin: 'null' }), APP)).toBe(false);
  });
});

describe('RateLimiter', () => {
  it('allows the limit, then blocks until the window ends, per key', () => {
    const limiter = new RateLimiter(3, 10_000);
    expect([1, 2, 3].map((i) => limiter.hit('a', i * 100).ok)).toEqual([true, true, true]);
    const blocked = limiter.hit('a', 500);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(blocked.retryAfterSeconds).toBeLessThanOrEqual(10);
    expect(limiter.hit('b', 500).ok).toBe(true); // another key is unaffected
    expect(limiter.hit('a', 10_200).ok).toBe(true); // a new window
  });
});

describe('cursor', () => {
  it('round trips values and rejects tampering', () => {
    expect(decodeCursor(encodeCursor(['Alfa', 'id-1']), 2)).toEqual(['Alfa', 'id-1']);
    expect(decodeCursor(encodeCursor([10, 'id-1']), 2)).toEqual([10, 'id-1']);
    for (const bad of [
      '!!!',
      encodeCursor(['only-one']),
      Buffer.from('{"a":1}').toString('base64url'),
      Buffer.from('[{"x":1},"y"]').toString('base64url'),
    ]) {
      try {
        decodeCursor(bad, 2);
        expect.unreachable(`accepted ${bad}`);
      } catch (error) {
        expect(isAppError(error, 'VALIDATION_FAILED')).toBe(true);
      }
    }
  });
});

describe('session tokens and cookies', () => {
  it('generates unguessable tokens and stores only their SHA-256', () => {
    const a = newToken();
    expect(a.length).toBeGreaterThanOrEqual(43);
    expect(newToken()).not.toBe(a);
    expect(hashToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(a)).not.toContain(a);
    expect(hashToken(a)).toBe(hashToken(a));
  });

  it('reads the token from the Cookie header among other cookies', () => {
    expect(readSessionToken(`theme=dark; ${SESSION_COOKIE}=abc.DEF-123; other=1`)).toBe(
      'abc.DEF-123',
    );
    expect(readSessionToken('theme=dark')).toBeNull();
    expect(readSessionToken(null)).toBeNull();
    expect(readSessionToken(`${SESSION_COOKIE}=`)).toBeNull();
  });

  it('sets httpOnly, SameSite=Lax and Secure only over https', () => {
    const secure = sessionCookie('tok', true);
    expect(secure).toMatch(/HttpOnly/);
    expect(secure).toMatch(/SameSite=Lax/);
    expect(secure).toMatch(/Secure/);
    // a SESSION cookie: no Max-Age and no Expires, so closing the browser drops it (R3.4)
    expect(secure).not.toMatch(/Max-Age/i);
    expect(secure).not.toMatch(/Expires/i);
    expect(sessionCookie('tok', false)).not.toMatch(/Secure/);
    expect(clearedSessionCookie(true)).toMatch(/Max-Age=0/);
  });
});

describe('passwords', () => {
  it('hashes with argon2id, verifies, and never throws on a broken hash', async () => {
    const hash = await hashPassword('Kopi-Susu-26');
    expect(hash).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword(hash, 'Kopi-Susu-26')).toBe(true);
    expect(await verifyPassword(hash, 'kopi-susu-26')).toBe(false);
    expect(await verifyPassword('not a hash', 'x')).toBe(false);
    expect(await hashPassword('Kopi-Susu-26')).not.toBe(hash); // salted
  });

  it('generates temporary passwords that satisfy the policy and avoid look alike characters', () => {
    for (let i = 0; i < 50; i++) {
      const password = generateTemporaryPassword('ba01');
      expect(password).toHaveLength(12);
      expect(checkPassword(password, 'ba01')).toBeNull();
      expect(password).not.toMatch(/[0OIl1]/);
    }
  });
});

describe('AppError', () => {
  it('carries a stable code and details', () => {
    const error = new AppError('CONFLICT', { field: 'skuCode' });
    expect(error.code).toBe('CONFLICT');
    expect(error.details).toEqual({ field: 'skuCode' });
    expect(isAppError(error, 'CONFLICT')).toBe(true);
    expect(isAppError(error, 'FORBIDDEN')).toBe(false);
    expect(isAppError(new Error('x'))).toBe(false);
  });
});

describe('errors the client sees', () => {
  beforeAll(() => {
    // the logger reads the configuration
    vi.stubEnv('APP_URL', 'http://app.test');
    vi.stubEnv('DATABASE_URL', 'postgres://x:y@127.0.0.1:1/z');
    vi.stubEnv('APP_SECRET', 'a-test-secret-that-is-at-least-32-characters-long');
    vi.stubEnv('LOG_LEVEL', 'silent');
  });

  const read = async (error: unknown) => {
    const response = errorResponse(error, 'req-12345678');
    return { response, body: await response.json() };
  };

  it('an unreachable database is a friendly 503 with Retry-After, no internals', async () => {
    for (const error of [
      { code: 'ECONNREFUSED', message: 'connect ECONNREFUSED 10.0.0.9:5432' },
      {
        message: 'Failed query: select 1 from users where id = $1',
        cause: { code: 'CONNECTION_CLOSED' },
      },
      { code: 'CONNECT_TIMEOUT' },
      { code: '57P01', message: 'terminating connection due to administrator command' },
    ]) {
      const { response, body } = await read(error);
      expect(response.status).toBe(503);
      expect(response.headers.get('retry-after')).toBe('5');
      expect(body.code).toBe('SERVICE_UNAVAILABLE');
      expect(body.message).toMatch(/Layanan sedang tidak bisa dijangkau.*5 detik/);
      expect(JSON.stringify(body)).not.toMatch(/ECONNREFUSED|10\.0\.0\.9|select|users|57P01/i);
    }
  });

  it('any other surprise is a plain 500 that says nothing about the cause', async () => {
    const { response, body } = await read(new Error('Cannot read properties of undefined'));
    expect(response.status).toBe(500);
    expect(body.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(body)).not.toContain('properties');
  });
});
