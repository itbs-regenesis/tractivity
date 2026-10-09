import { sql } from 'drizzle-orm';
import { boolean, check, index, pgTable, text, unique } from 'drizzle-orm/pg-core';
import { USER_ROLES } from '@/domain/enums';
import { createdAt, fk, inList, pk, ts } from './columns';

export const users = pgTable(
  'users',
  {
    id: pk(),
    username: text().notNull(),
    fullName: text().notNull(),
    phone: text(),
    role: text().notNull(),
    passwordHash: text().notNull(),
    mustChangePassword: boolean().notNull().default(true),
    isActive: boolean().notNull().default(true),
    lastLoginAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [
    unique('users_username_key').on(t.username),
    check('users_username_format_chk', sql`${t.username} ~ '^[a-z0-9._-]{3,32}$'`),
    check('users_role_chk', inList(t.role, USER_ROLES)),
  ],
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
    unique('sessions_token_hash_key').on(t.tokenHash),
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
