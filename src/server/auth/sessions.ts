import { createHash, randomBytes } from 'node:crypto';
import { and, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import { isStaffRole, type UserRole } from '@/domain/enums';
import type { Db, Tx } from '../db/client';
import { newId } from '../db/ids';
import { sessions, users } from '../db/schema';

export const SESSION_COOKIE = 'tractivity_session';
const DAY = 24 * 60 * 60 * 1000;
/** Rolling idle limit: a device unused this long is signed out. */
export const SESSION_IDLE_MS = 30 * DAY;
/** Absolute limit: even a daily used device signs in again after this. */
export const SESSION_ABSOLUTE_MS = 90 * DAY;
/** The expiry only moves forward when the last write is older than this (one write per hour). */
const TOUCH_INTERVAL_MS = 60 * 60 * 1000;

export type SessionUser = {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  mustChangePassword: boolean;
  /** Two factor sign in is switched on for this account. */
  totpEnabled: boolean;
  /** A Manager or SPV who has not switched on two factor yet: nothing else is allowed until then. */
  needsTotpSetup: boolean;
};
export type ResolvedSession = { sessionId: string; user: SessionUser };

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

export async function createSession(
  db: Db | Tx,
  input: { userId: string; userAgent: string | null; ip: string | null; now: Date },
): Promise<{ token: string; sessionId: string; expiresAt: Date }> {
  const token = newToken();
  const sessionId = newId();
  const expiresAt = new Date(input.now.getTime() + SESSION_IDLE_MS);
  await db.insert(sessions).values({
    id: sessionId,
    userId: input.userId,
    tokenHash: hashToken(token),
    userAgent: input.userAgent?.slice(0, 300) ?? null,
    ip: input.ip,
    lastSeenAt: input.now,
    expiresAt,
    createdAt: input.now,
  });
  return { token, sessionId, expiresAt };
}

/**
 * Finds the signed in user for a token, or null. A session is valid while it is not revoked, not
 * past its idle expiry, not past the absolute limit, and its user is active. Valid use slides the
 * idle expiry forward (never beyond the absolute limit).
 */
export async function resolveSession(
  db: Db | Tx,
  token: string,
  now: Date,
): Promise<ResolvedSession | null> {
  const [row] = await db
    .select({
      sessionId: sessions.id,
      createdAt: sessions.createdAt,
      lastSeenAt: sessions.lastSeenAt,
      expiresAt: sessions.expiresAt,
      revokedAt: sessions.revokedAt,
      id: users.id,
      username: users.username,
      fullName: users.fullName,
      role: users.role,
      mustChangePassword: users.mustChangePassword,
      isActive: users.isActive,
      totpEnabledAt: users.totpEnabledAt,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.tokenHash, hashToken(token)));

  if (!row || row.revokedAt || !row.isActive) return null;
  if (row.expiresAt.getTime() <= now.getTime()) return null;
  const absoluteEnd = row.createdAt.getTime() + SESSION_ABSOLUTE_MS;
  if (absoluteEnd <= now.getTime()) return null;

  if (now.getTime() - row.lastSeenAt.getTime() >= TOUCH_INTERVAL_MS) {
    const expiresAt = new Date(Math.min(now.getTime() + SESSION_IDLE_MS, absoluteEnd));
    await db
      .update(sessions)
      .set({ lastSeenAt: now, expiresAt })
      .where(eq(sessions.id, row.sessionId));
  }

  return {
    sessionId: row.sessionId,
    user: {
      id: row.id,
      username: row.username,
      fullName: row.fullName,
      role: row.role as UserRole,
      mustChangePassword: row.mustChangePassword,
      totpEnabled: row.totpEnabledAt !== null,
      needsTotpSetup: isStaffRole(row.role as UserRole) && row.totpEnabledAt === null,
    },
  };
}

/** Revokes one of the user's own sessions. Returns false if it is not theirs or already gone. */
export async function revokeSession(
  db: Db | Tx,
  userId: string,
  sessionId: string,
  now: Date,
): Promise<boolean> {
  const rows = await db
    .update(sessions)
    .set({ revokedAt: now })
    .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId), isNull(sessions.revokedAt)))
    .returning({ id: sessions.id });
  return rows.length > 0;
}

/** Signs a user out everywhere, optionally keeping one session (the one making the change). */
export async function revokeAllSessions(
  db: Db | Tx,
  userId: string,
  now: Date,
  keepSessionId?: string,
): Promise<number> {
  const rows = await db
    .update(sessions)
    .set({ revokedAt: now })
    .where(
      and(
        eq(sessions.userId, userId),
        isNull(sessions.revokedAt),
        keepSessionId ? ne(sessions.id, keepSessionId) : sql`true`,
      ),
    )
    .returning({ id: sessions.id });
  return rows.length;
}

export type DeviceInfo = {
  id: string;
  userAgent: string | null;
  ip: string | null;
  createdAt: Date;
  lastSeenAt: Date;
};

export async function listActiveSessions(
  db: Db | Tx,
  userId: string,
  now: Date,
): Promise<DeviceInfo[]> {
  const rows = await db
    .select({
      id: sessions.id,
      userAgent: sessions.userAgent,
      ip: sessions.ip,
      createdAt: sessions.createdAt,
      lastSeenAt: sessions.lastSeenAt,
      expiresAt: sessions.expiresAt,
    })
    .from(sessions)
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)))
    .orderBy(desc(sessions.lastSeenAt));
  return rows
    .filter((r) => r.expiresAt.getTime() > now.getTime())
    .map(({ expiresAt: _expiresAt, ...device }) => device);
}

/** Cookie helpers. The token lives only in this httpOnly cookie. */
export function readSessionToken(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === SESSION_COOKIE) return rest.join('=') || null;
  }
  return null;
}

export function sessionCookie(token: string, secure: boolean): string {
  const maxAge = Math.floor(SESSION_IDLE_MS / 1000);
  return `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}

export function clearedSessionCookie(secure: boolean): string {
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}
