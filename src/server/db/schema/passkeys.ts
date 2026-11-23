import { sql } from 'drizzle-orm';
import { bigint, check, index, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { createdAt, fk, inList, pk, ts } from './columns';
import { users } from './identity';

/**
 * A fingerprint or face credential (WebAuthn platform authenticator) a person registered on one
 * device (R3.2). Only the PUBLIC key is stored: the private key never leaves the device. A credential
 * is never deleted, it is revoked (revoked_at), so the history of devices stays and is audited.
 */
export const passkeys = pgTable(
  'passkeys',
  {
    id: pk(),
    userId: fk()
      .notNull()
      .references(() => users.id),
    /** The credential id the browser reports, base64url. Unique across all users. */
    credentialId: text().notNull(),
    /** The COSE public key, base64url. */
    publicKey: text().notNull(),
    /** The signature counter last seen; a replayed or cloned credential shows up as a counter that does not grow. */
    counter: bigint({ mode: 'number' }).notNull().default(0),
    /** How the authenticator can be reached (internal, hybrid, ...), as the browser reports. */
    transports: text().array().notNull().default(sql`'{}'::text[]`),
    /** A name the person gave the device ("Tablet toko"). */
    deviceLabel: text().notNull(),
    /** A multi device (synced) credential or a single device one. */
    deviceType: text().notNull().default('singleDevice'),
    createdAt: createdAt(),
    lastUsedAt: ts(),
    revokedAt: ts(),
  },
  (t) => [
    uniqueIndex('passkeys_credential_id_key').on(t.credentialId),
    index('passkeys_user_idx').on(t.userId),
    check('passkeys_device_type_chk', inList(t.deviceType, ['singleDevice', 'multiDevice'])),
  ],
);

/**
 * A challenge the server handed out for one registration or one sign in. It is used once and lives
 * five minutes. Kept in the database (not in memory) so it works with more than one server process.
 */
export const webauthnChallenges = pgTable(
  'webauthn_challenges',
  {
    id: pk(),
    /** The base64url challenge the browser has to sign. */
    challenge: text().notNull(),
    purpose: text().notNull(),
    /** Who is registering; null for a sign in, where the person is not known yet. */
    userId: fk().references(() => users.id),
    expiresAt: ts().notNull(),
    usedAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('webauthn_challenges_challenge_key').on(t.challenge),
    check('webauthn_challenges_purpose_chk', inList(t.purpose, ['register', 'login'])),
  ],
);
