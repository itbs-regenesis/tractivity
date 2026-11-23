import { createHash, randomBytes } from 'node:crypto';
import { and, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import type { UserRole } from '@/domain/enums';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db, Tx } from '../db/client';
import { newId } from '../db/ids';
import { sessions, users } from '../db/schema';
import { getSettings } from '../services/settings';

export const SESSION_COOKIE = 'tractivity_session';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

/**
 * How long a session lives (R3.4). Two independent limits, both enforced on the server:
 *  - idle: a session with no activity for this long is over, even if the cookie is still there;
 *  - absolute: a session is over this long after sign in, whatever the activity.
 * Both are settings (`session_idle_minutes`, `session_absolute_hours`) that only the Superadmin changes.
 */
export type SessionPolicy = { idleMs: number; absoluteMs: number };
export const DEFAULT_SESSION_POLICY: SessionPolicy = { idleMs: 20 * MINUTE, absoluteMs: 12 * HOUR };

/** The last time written for a session moves only after this long, so a burst of calls is one write. */
const TOUCH_INTERVAL_MS = 15 * 1000;

const POLICY_CACHE_MS = 10 * 1000;
let cachedPolicy: { at: number; policy: SessionPolicy } | null = null;

/** Forgets the cached policy (tests, and the settings service after a change). */
export function resetSessionPolicyCache(): void {
  cachedPolicy = null;
}

/** The policy in force. Read from the settings at most once every 10 seconds per process. */
export async function sessionPolicy(
  db: Db | Tx,
  nowMs: number = Date.now(),
): Promise<SessionPolicy> {
  if (cachedPolicy && nowMs - cachedPolicy.at < POLICY_CACHE_MS && nowMs >= cachedPolicy.at) {
    return cachedPolicy.policy;
  }
  const settings = await getSettings(db);
  const policy: SessionPolicy = {
    idleMs: settings.session_idle_minutes * MINUTE,
    absoluteMs: settings.session_absolute_hours * HOUR,
  };
  cachedPolicy = { at: nowMs, policy };
  return policy;
}

export type SessionUser = {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  mustChangePassword: boolean;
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
  input: {
    userId: string;
    userAgent: string | null;
    ip: string | null;
    now: Date;
    policy?: SessionPolicy;
  },
): Promise<{ token: string; sessionId: string; expiresAt: Date }> {
  const policy = input.policy ?? (await sessionPolicy(db, input.now.getTime()));
  const token = newToken();
  const sessionId = newId();
  // expires_at is the absolute end; the idle end moves with activity and is last_seen_at + idle
  const expiresAt = new Date(input.now.getTime() + policy.absoluteMs);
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

export type ResolveOptions = {
  /**
   * Whether this request counts as the person being active (default true). A background request
   * (a poll, the sync of the offline queue, a push event) passes false: it may use a live session
   * but never keeps it alive.
   */
  touch?: boolean;
  policy?: SessionPolicy;
};

/**
 * Finds the signed in user for a token, or null. A session is valid while it is not revoked, its
 * user is active, it is younger than the absolute limit and its last activity is younger than the
 * idle limit. An expired session is marked ended (and audited once) so it cannot come back, even if
 * the policy is loosened later. Activity moves `last_seen_at` forward, at most every 15 seconds.
 */
export async function resolveSession(
  db: Db | Tx,
  token: string,
  now: Date,
  options: ResolveOptions = {},
): Promise<ResolvedSession | null> {
  const [row] = await db
    .select({
      sessionId: sessions.id,
      createdAt: sessions.createdAt,
      lastSeenAt: sessions.lastSeenAt,
      revokedAt: sessions.revokedAt,
      id: users.id,
      username: users.username,
      fullName: users.fullName,
      role: users.role,
      mustChangePassword: users.mustChangePassword,
      isActive: users.isActive,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.tokenHash, hashToken(token)));

  if (!row || row.revokedAt || !row.isActive) return null;

  const policy = options.policy ?? (await sessionPolicy(db, now.getTime()));
  const nowMs = now.getTime();
  const absoluteOver = row.createdAt.getTime() + policy.absoluteMs <= nowMs;
  const idleOver = row.lastSeenAt.getTime() + policy.idleMs <= nowMs;
  if (absoluteOver || idleOver) {
    await endSession(db, row.sessionId, row.id, now, absoluteOver ? 'absolute' : 'idle');
    return null;
  }

  if (options.touch !== false && nowMs - row.lastSeenAt.getTime() >= TOUCH_INTERVAL_MS) {
    await db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, row.sessionId));
  }

  return {
    sessionId: row.sessionId,
    user: {
      id: row.id,
      username: row.username,
      fullName: row.fullName,
      role: row.role as UserRole,
      mustChangePassword: row.mustChangePassword,
    },
  };
}

/** Marks a session ended because its time ran out, and writes one audit entry for it. */
async function endSession(
  db: Db | Tx,
  sessionId: string,
  userId: string,
  now: Date,
  why: 'idle' | 'absolute',
): Promise<void> {
  const ended = await db
    .update(sessions)
    .set({ revokedAt: now })
    .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)))
    .returning({ id: sessions.id });
  if (ended.length === 0) return; // another request ended it first
  const context: RequestContext = { requestId: null, ip: null, actorUserId: userId };
  await writeAudit(db, context, {
    action: 'auth.session_expired',
    entityType: 'session',
    entityId: sessionId,
    after: { why },
  });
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

/** The sessions of a user that are still alive under the policy: not revoked, not idle, not too old. */
export async function listActiveSessions(
  db: Db | Tx,
  userId: string,
  now: Date,
): Promise<DeviceInfo[]> {
  const policy = await sessionPolicy(db, now.getTime());
  const rows = await db
    .select({
      id: sessions.id,
      userAgent: sessions.userAgent,
      ip: sessions.ip,
      createdAt: sessions.createdAt,
      lastSeenAt: sessions.lastSeenAt,
    })
    .from(sessions)
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)))
    .orderBy(desc(sessions.lastSeenAt));
  return rows.filter(
    (r) =>
      r.createdAt.getTime() + policy.absoluteMs > now.getTime() &&
      r.lastSeenAt.getTime() + policy.idleMs > now.getTime(),
  );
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

/**
 * A SESSION cookie: no Max-Age and no Expires, so closing the browser drops it. The server enforces
 * the idle and absolute limits on its own, so a browser that keeps the cookie changes nothing.
 */
export function sessionCookie(token: string, secure: boolean): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}

export function clearedSessionCookie(secure: boolean): string {
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}
