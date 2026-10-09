import { describe, expect, it } from 'vitest';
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
import { clientIp } from '@/server/http/api';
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
    expect(secure).toMatch(/Max-Age=2592000/); // 30 days
    expect(sessionCookie('tok', false)).not.toMatch(/Secure/);
    expect(clearedSessionCookie(true)).toMatch(/Max-Age=0/);
  });
});

describe('clientIp', () => {
  it('trusts only the rightmost forwarded address, which our proxy appended', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': '6.6.6.6, 10.0.0.9' }))).toBe('10.0.0.9');
    expect(clientIp(new Headers({ 'x-forwarded-for': '10.0.0.9' }))).toBe('10.0.0.9');
    expect(clientIp(new Headers({ 'x-real-ip': '10.1.1.1' }))).toBe('10.1.1.1');
    expect(clientIp(new Headers())).toBeNull();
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
