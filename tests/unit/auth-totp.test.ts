import { describe, expect, it } from 'vitest';
import { openWith, sealWith } from '@/server/auth/secrets';
import {
  base32Decode,
  base32Encode,
  generateRecoveryCode,
  generateSecret,
  hashRecoveryCode,
  hotp,
  normalizeRecoveryCode,
  otpauthUri,
  stepOf,
  totpAt,
  verifyTotp,
} from '@/server/auth/totp';

// RFC 6238 appendix B: the SHA-1 secret is the ASCII text 12345678901234567890
const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890'));

describe('base32', () => {
  it('matches the RFC 4648 vectors', () => {
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
    expect(base32Decode('MZXW6YTBOI').toString()).toBe('foobar');
    expect(base32Encode(Buffer.from('f'))).toBe('MY');
  });

  it('round trips and tolerates spaces, dashes and lowercase', () => {
    const secret = generateSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Decode(secret).length).toBe(20);
    expect(base32Encode(base32Decode(secret))).toBe(secret);
    expect(
      base32Decode(`${secret.slice(0, 8)} - ${secret.slice(8).toLowerCase()}`).equals(
        base32Decode(secret),
      ),
    ).toBe(true);
    expect(() => base32Decode('not*base32')).toThrow();
  });
});

describe('TOTP (RFC 6238)', () => {
  it('reproduces the SHA-1 test vectors', () => {
    const vectors: Array<[number, string]> = [
      [59, '94287082'],
      [1111111109, '07081804'],
      [1111111111, '14050471'],
      [1234567890, '89005924'],
      [2000000000, '69279037'],
      [20000000000, '65353130'],
    ];
    for (const [seconds, expected] of vectors) {
      expect(totpAt(RFC_SECRET, seconds * 1000, 8)).toBe(expected);
    }
  });

  it('produces six digits by default', () => {
    expect(totpAt(RFC_SECRET, 59_000)).toBe('287082');
    expect(hotp(Buffer.from('12345678901234567890'), 0)).toBe('755224'); // RFC 4226 vector
  });

  it('accepts the current code and one step of drift either way', () => {
    const now = 1_700_000_000_000;
    for (const drift of [-30_000, 0, 30_000]) {
      const code = totpAt(RFC_SECRET, now + drift);
      expect(verifyTotp(RFC_SECRET, code, now, null).ok).toBe(true);
    }
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, now + 90_000), now, null).ok).toBe(false);
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, now - 90_000), now, null).ok).toBe(false);
  });

  it('refuses a code that was already used, or an older one', () => {
    const now = 1_700_000_000_000;
    const code = totpAt(RFC_SECRET, now);
    const first = verifyTotp(RFC_SECRET, code, now, null);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.step).toBe(stepOf(now));
    expect(verifyTotp(RFC_SECRET, code, now, first.step).ok).toBe(false);
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, now - 30_000), now, first.step).ok).toBe(
      false,
    );
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, now + 30_000), now, first.step).ok).toBe(true);
  });

  it('rejects anything that is not six digits', () => {
    for (const bad of ['', '12345', '1234567', 'abcdef', '12 34 5x']) {
      expect(verifyTotp(RFC_SECRET, bad, 59_000, null).ok).toBe(false);
    }
    expect(verifyTotp(RFC_SECRET, '287 082', 59_000, null).ok).toBe(true);
  });

  it('builds a link authenticator apps understand', () => {
    const uri = otpauthUri({ secret: RFC_SECRET, account: 'budi', issuer: 'Retail Tracker' });
    expect(uri).toContain('otpauth://totp/Retail%20Tracker:budi?');
    expect(uri).toContain(`secret=${RFC_SECRET}`);
    expect(uri).toContain('digits=6');
    expect(uri).toContain('period=30');
  });
});

describe('recovery codes', () => {
  it('look like abcd-efgh without look-alike characters', () => {
    for (let i = 0; i < 50; i++)
      expect(generateRecoveryCode()).toMatch(/^[a-hj-km-np-z2-9]{4}-[a-hj-km-np-z2-9]{4}$/);
  });

  it('are hashed so that case, dashes and spaces do not matter', () => {
    expect(normalizeRecoveryCode(' ABCD-efgh ')).toBe('abcdefgh');
    expect(hashRecoveryCode('ABCD-EFGH')).toBe(hashRecoveryCode('abcdefgh'));
    expect(hashRecoveryCode('abcd-efgh')).not.toBe(hashRecoveryCode('abcd-efgi'));
    expect(hashRecoveryCode('abcd-efgh')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('are unlikely to repeat', () => {
    expect(new Set(Array.from({ length: 200 }, generateRecoveryCode)).size).toBe(200);
  });
});

describe('sealing secrets at rest', () => {
  const SECRET = 'a-test-secret-that-is-at-least-32-characters-long';

  it('round trips and never stores the plain text', () => {
    const sealed = sealWith(SECRET, RFC_SECRET);
    expect(sealed).not.toContain(RFC_SECRET);
    expect(sealed.startsWith('v1.')).toBe(true);
    expect(openWith(SECRET, sealed)).toBe(RFC_SECRET);
  });

  it('uses a fresh nonce every time', () => {
    expect(sealWith(SECRET, 'x')).not.toBe(sealWith(SECRET, 'x'));
  });

  it('cannot be opened with another secret or after tampering', () => {
    const sealed = sealWith(SECRET, RFC_SECRET);
    expect(() => openWith('another-secret-that-is-also-long-enough-ok', sealed)).toThrow();
    const parts = sealed.split('.');
    parts[3] = `${parts[3]?.slice(0, -2)}AA`;
    expect(() => openWith(SECRET, parts.join('.'))).toThrow();
    expect(() => openWith(SECRET, 'garbage')).toThrow();
  });

  it('refuses a tag that was cut short (Node would accept 4 bytes without a stated length)', () => {
    const sealed = sealWith(SECRET, RFC_SECRET);
    const parts = sealed.split('.');
    const tag = Buffer.from(parts[2] as string, 'base64url');
    for (const length of [4, 8, 12, 15]) {
      parts[2] = tag.subarray(0, length).toString('base64url');
      expect(() => openWith(SECRET, parts.join('.'))).toThrow();
    }
    // and the real tag is 16 bytes
    expect(tag.length).toBe(16);
  });
});
