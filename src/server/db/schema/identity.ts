import { sql } from 'drizzle-orm';
import { bigint, boolean, check, index, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { USER_ROLES } from '@/domain/enums';
import { createdAt, fk, inList, pk, ts } from './columns';

export const users = pgTable(
  'users',
  {
    id: pk(),
    username: text().notNull(),
    /** Optional second way to sign in. Stored lowercased. */
    email: text(),
    fullName: text().notNull(),
    phone: text(),
    role: text().notNull(),
    passwordHash: text().notNull(),
    mustChangePassword: boolean().notNull().default(true),
    isActive: boolean().notNull().default(true),
    /** AES-256-GCM sealed TOTP secret (no longer used: two factor was removed in revision 8, the column stays so it can come back). Null until enrolment starts. */
    totpSecretEnc: text(),
    /** Set when the first code was confirmed. Enrolment is pending while the secret exists but this is null. */
    totpEnabledAt: ts(),
    /** The 30 second step of the last accepted code, so one code cannot be used twice. */
    totpLastStep: bigint({ mode: 'number' }),
    lastLoginAt: ts(),
    isDummy: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: ts().notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('users_username_key').on(t.username),
    uniqueIndex('users_email_key').on(t.email).where(sql`${t.email} is not null`),
    // letters, digits and . _ + -, optionally followed by one @domain: an email address is a
    // valid username (R3.3)
    check(
      'users_username_format_chk',
      sql`${t.username} ~ '^[a-z0-9][a-z0-9._+-]*(@[a-z0-9][a-z0-9.-]*[.][a-z]{2,})?$' and char_length(${t.username}) between 3 and 254`,
    ),
    check('users_email_lower_chk', sql`${t.email} is null or ${t.email} = lower(${t.email})`),
    check('users_role_chk', inList(t.role, USER_ROLES)),
    index('users_role_idx').on(t.role),
  ],
);

/** One time recovery codes for two factor sign in. Only the SHA-256 of each code is stored. */
export const recoveryCodes = pgTable(
  'recovery_codes',
  {
    id: pk(),
    userId: fk()
      .notNull()
      .references(() => users.id),
    codeHash: text().notNull(),
    usedAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [index('recovery_codes_user_idx').on(t.userId)],
);

export const sessions = pgTable(
  'sessions',
  {
    id: pk(),
    userId: fk()
      .notNull()
      .references(() => users.id),
    /** SHA-256 of the opaque token. The token itself is never stored. */
    tokenHash: text().notNull(),
    userAgent: text(),
    ip: text(),
    lastSeenAt: ts().notNull().defaultNow(),
    expiresAt: ts().notNull(),
    revokedAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('sessions_token_hash_key').on(t.tokenHash),
    index('sessions_user_idx').on(t.userId),
    index('sessions_expires_idx').on(t.expiresAt),
    check('sessions_expiry_chk', sql`${t.expiresAt} > ${t.createdAt}`),
  ],
);

/**
 * Sign in attempts, for throttling (per username and per IP) and lockout. Rows older than a day
 * are pruned by the login service. Usernames are stored lowercased exactly as typed, even when
 * no such user exists, so probing unknown names is throttled too.
 */
/**
 * A browser that skipped the two factor code at sign in because the person asked to remember it.
 * Only the SHA-256 of the cookie token is stored. A device is switched off (revoked_at), never
 * deleted, so the history of which devices were trusted stays in the table and in the audit log.
 */
export const trustedDevices = pgTable(
  'trusted_devices',
  {
    id: pk(),
    userId: fk()
      .notNull()
      .references(() => users.id),
    tokenHash: text().notNull(),
    userAgent: text(),
    lastUsedAt: ts().notNull().defaultNow(),
    expiresAt: ts().notNull(),
    revokedAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('trusted_devices_token_hash_key').on(t.tokenHash),
    index('trusted_devices_user_idx').on(t.userId),
    check('trusted_devices_expiry_chk', sql`${t.expiresAt} > ${t.createdAt}`),
  ],
);

export const loginAttempts = pgTable(
  'login_attempts',
  {
    id: pk(),
    username: text().notNull(),
    ip: text(),
    succeeded: boolean().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('login_attempts_username_idx').on(t.username, t.createdAt),
    index('login_attempts_ip_idx').on(t.ip, t.createdAt),
  ],
);
