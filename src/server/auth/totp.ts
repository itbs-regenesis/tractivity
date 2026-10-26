import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/** RFC 6238 time based one time passwords (SHA-1, 6 digits, 30 second steps), the Authenticator default. */
export const STEP_SECONDS = 30;
export const DIGITS = 6;
/** One step either side of now is accepted, to forgive a few seconds of clock drift. */
const WINDOW_STEPS = 1;

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Buffer {
  const clean = text.replace(/[\s=-]/g, '').toUpperCase();
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const char of clean) {
    const index = ALPHABET.indexOf(char);
    if (index < 0) throw new RangeError('not base32');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** A fresh 160 bit secret as base32 text, the size the RFC recommends. */
export function generateSecret(): string {
  return base32Encode(randomBytes(20));
}

export function hotp(secret: Buffer, counter: number, digits = DIGITS): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac('sha1', secret).update(message).digest();
  const offset = (mac[mac.length - 1] as number) & 15;
  const binary =
    (((mac[offset] as number) & 127) << 24) |
    (((mac[offset + 1] as number) & 255) << 16) |
    (((mac[offset + 2] as number) & 255) << 8) |
    ((mac[offset + 3] as number) & 255);
  return String(binary % 10 ** digits).padStart(digits, '0');
}

export const stepOf = (ms: number): number => Math.floor(ms / 1000 / STEP_SECONDS);

export function totpAt(secretBase32: string, ms: number, digits = DIGITS): string {
  return hotp(base32Decode(secretBase32), stepOf(ms), digits);
}

const safeEqual = (a: string, b: string): boolean => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * Checks a code. A step at or before `lastStep` is refused, so a code that was already used (or
 * shoulder surfed right after) cannot be replayed. Returns the matching step to store.
 */
export function verifyTotp(
  secretBase32: string,
  code: string,
  nowMs: number,
  lastStep: number | null,
): { ok: true; step: number } | { ok: false } {
  const clean = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(clean)) return { ok: false };
  const secret = base32Decode(secretBase32);
  const now = stepOf(nowMs);
  for (let offset = -WINDOW_STEPS; offset <= WINDOW_STEPS; offset++) {
    const step = now + offset;
    if (lastStep !== null && step <= lastStep) continue;
    if (safeEqual(hotp(secret, step), clean)) return { ok: true, step };
  }
  return { ok: false };
}

export function otpauthUri(input: { secret: string; account: string; issuer: string }): string {
  const label = `${encodeURIComponent(input.issuer)}:${encodeURIComponent(input.account)}`;
  const params = new URLSearchParams({
    secret: input.secret,
    issuer: input.issuer,
    algorithm: 'SHA1',
    digits: String(DIGITS),
    period: String(STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

// No look-alike characters, so a code written on paper can be typed back without doubt.
const RECOVERY_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export const RECOVERY_CODE_COUNT = 8;

/** "abcd-efgh": 8 characters from a 31 symbol alphabet (about 40 bits each). */
export function generateRecoveryCode(): string {
  let code = '';
  for (let i = 0; i < 8; i++) {
    if (i === 4) code += '-';
    code += RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)];
  }
  return code;
}

export const normalizeRecoveryCode = (code: string): string =>
  code.toLowerCase().replace(/[^a-z0-9]/g, '');

export const hashRecoveryCode = (code: string): string =>
  createHash('sha256')
    .update(`recovery:${normalizeRecoveryCode(code)}`)
    .digest('hex');
