import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { getConfig } from '../config';

/**
 * Seals small secrets (TOTP seeds) at rest with AES-256-GCM. The key is derived from APP_SECRET, so
 * a database dump alone is not enough to read them. Format: v1.<iv>.<tag>.<ciphertext>, base64url.
 */
/** The tag is always 16 bytes. Without a stated length Node accepts a tag cut down to 4 bytes. */
const TAG_BYTES = 16;

const key = (secret: string): Buffer =>
  createHash('sha256').update(`uriage-seal-v1:${secret}`).digest();

export function sealWith(secret: string, plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(secret), iv, {
    authTagLength: TAG_BYTES,
  });
  const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return ['v1', iv, cipher.getAuthTag(), body]
    .map((p) => (typeof p === 'string' ? p : p.toString('base64url')))
    .join('.');
}

/** Throws when the value was not sealed with this secret or has been tampered with. */
export function openWith(secret: string, sealed: string): string {
  const [version, iv, tag, body] = sealed.split('.');
  if (version !== 'v1' || !iv || !tag || !body) throw new Error('unsupported sealed value');
  const tagBytes = Buffer.from(tag, 'base64url');
  if (tagBytes.length !== TAG_BYTES) throw new Error('unsupported sealed value');
  const decipher = createDecipheriv('aes-256-gcm', key(secret), Buffer.from(iv, 'base64url'), {
    authTagLength: TAG_BYTES,
  });
  decipher.setAuthTag(tagBytes);
  return Buffer.concat([
    decipher.update(Buffer.from(body, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

export const seal = (plaintext: string): string => sealWith(getConfig().APP_SECRET, plaintext);
export const open = (sealed: string): string => openWith(getConfig().APP_SECRET, sealed);
