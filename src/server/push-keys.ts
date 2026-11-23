import { createECDH } from 'node:crypto';

/**
 * The truth about the Web Push (VAPID) keys, read without sending anything. A silent failure is
 * the worst outcome (R10), so every way the keys can be wrong has its own reason:
 *
 *  - NO_KEYS            neither key is set (the server was installed before notifications existed,
 *                       or the keys were never made);
 *  - ONE_KEY_MISSING    only one of the two is set;
 *  - BAD_PUBLIC_KEY     not a base64url uncompressed P-256 point (65 bytes starting with 0x04);
 *  - BAD_PRIVATE_KEY    not a base64url 32 byte P-256 private key;
 *  - KEYS_DO_NOT_MATCH  both look right but the public key is not the one of the private key, so
 *                       the push services refuse every message.
 */
export type VapidReason =
  | 'NO_KEYS'
  | 'ONE_KEY_MISSING'
  | 'BAD_PUBLIC_KEY'
  | 'BAD_PRIVATE_KEY'
  | 'KEYS_DO_NOT_MATCH';

export type VapidCheck = { ok: true } | { ok: false; reason: VapidReason };

const BASE64URL = /^[A-Za-z0-9_-]+$/;

function decode(text: string): Buffer | null {
  if (!BASE64URL.test(text)) return null;
  return Buffer.from(text, 'base64url');
}

export function checkVapid(keys: {
  publicKey: string | undefined;
  privateKey: string | undefined;
}): VapidCheck {
  const { publicKey, privateKey } = keys;
  if (!publicKey && !privateKey) return { ok: false, reason: 'NO_KEYS' };
  if (!publicKey || !privateKey) return { ok: false, reason: 'ONE_KEY_MISSING' };
  const pub = decode(publicKey);
  if (pub?.length !== 65 || pub[0] !== 0x04) return { ok: false, reason: 'BAD_PUBLIC_KEY' };
  const priv = decode(privateKey);
  if (priv?.length !== 32) return { ok: false, reason: 'BAD_PRIVATE_KEY' };
  try {
    const ecdh = createECDH('prime256v1');
    ecdh.setPrivateKey(priv);
    if (!ecdh.getPublicKey().equals(pub)) return { ok: false, reason: 'KEYS_DO_NOT_MATCH' };
  } catch {
    // a private key that is not a valid scalar on the curve
    return { ok: false, reason: 'BAD_PRIVATE_KEY' };
  }
  return { ok: true };
}
