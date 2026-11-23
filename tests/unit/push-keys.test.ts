import { createECDH, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { checkVapid } from '@/server/push-keys';

/** A real P-256 pair in the format Web Push wants: URL safe base64, 65 and 32 bytes. */
function pair() {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    publicKey: ecdh.getPublicKey().toString('base64url'),
    privateKey: ecdh.getPrivateKey().toString('base64url'),
  };
}

describe('checkVapid', () => {
  it('accepts a real pair, and nothing else is needed', () => {
    expect(checkVapid(pair())).toEqual({ ok: true });
  });

  it('says NO_KEYS when neither is set, and ONE_KEY_MISSING when only one is', () => {
    expect(checkVapid({ publicKey: undefined, privateKey: undefined })).toEqual({
      ok: false,
      reason: 'NO_KEYS',
    });
    const keys = pair();
    expect(checkVapid({ publicKey: keys.publicKey, privateKey: undefined })).toEqual({
      ok: false,
      reason: 'ONE_KEY_MISSING',
    });
    expect(checkVapid({ publicKey: undefined, privateKey: keys.privateKey })).toEqual({
      ok: false,
      reason: 'ONE_KEY_MISSING',
    });
  });

  it('names a public key that is not a key', () => {
    const keys = pair();
    for (const publicKey of [
      'short',
      'not base64 !!!',
      randomBytes(65).toString('base64url'),
      keys.privateKey,
    ]) {
      expect(checkVapid({ publicKey, privateKey: keys.privateKey }), publicKey).toEqual({
        ok: false,
        reason: 'BAD_PUBLIC_KEY',
      });
    }
  });

  it('names a private key that is not a key', () => {
    const keys = pair();
    for (const privateKey of ['short', 'spaces are not base64url', keys.publicKey]) {
      expect(checkVapid({ publicKey: keys.publicKey, privateKey }), privateKey).toEqual({
        ok: false,
        reason: 'BAD_PRIVATE_KEY',
      });
    }
    // all zero bytes are not a valid scalar on the curve
    expect(
      checkVapid({
        publicKey: keys.publicKey,
        privateKey: Buffer.alloc(32).toString('base64url'),
      }),
    ).toEqual({ ok: false, reason: 'BAD_PRIVATE_KEY' });
  });

  it('names two keys that are each fine but not a pair', () => {
    const a = pair();
    const b = pair();
    expect(checkVapid({ publicKey: a.publicKey, privateKey: b.privateKey })).toEqual({
      ok: false,
      reason: 'KEYS_DO_NOT_MATCH',
    });
  });
});
