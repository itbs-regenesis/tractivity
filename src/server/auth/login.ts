import { and, desc, eq, gt, lt, max } from 'drizzle-orm';
import type { UserRole } from '@/domain/enums';
import { AppError } from '@/domain/errors';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db } from '../db/client';
import { newId } from '../db/ids';
import { loginAttempts, users } from '../db/schema';
import { dummyHash, verifyPassword } from './passwords';
import { createSession, type SessionUser } from './sessions';

/** A failure counts for this long. */
export const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
/** Failures per username inside the window that lock that username. */
export const USER_FAILURE_LIMIT = 5;
/**
 * Different usernames that failed from one IP inside the window before that IP is locked. It counts
 * usernames, not attempts: one person guessing one account is stopped by the username lock, and
 * several colleagues behind one office address who mistype do not lock each other out. Only a
 * sweep across many accounts reaches it.
 */
export const IP_USERNAME_LIMIT = 10;

/**
 * Seconds until sign in is allowed again, or 0. Only failures since the last success count, so a
 * correct sign in clears the username's slate. The lock lifts when the oldest failure among the
 * newest N leaves the window.
 */
async function lockedForSeconds(
  db: Db,
  column: 'username' | 'ip',
  value: string,
  limit: number,
  now: Date,
): Promise<number> {
  const windowStart = new Date(now.getTime() - LOCKOUT_WINDOW_MS);
  const field = column === 'username' ? loginAttempts.username : loginAttempts.ip;

  const [lastSuccess] = await db
    .select({ at: loginAttempts.createdAt })
    .from(loginAttempts)
    .where(
      and(
        eq(field, value),
        eq(loginAttempts.succeeded, true),
        gt(loginAttempts.createdAt, windowStart),
      ),
    )
    .orderBy(desc(loginAttempts.createdAt))
    .limit(1);
  const since = lastSuccess ? lastSuccess.at : windowStart;

  const failures = await db
    .select({ at: loginAttempts.createdAt })
    .from(loginAttempts)
    .where(
      and(eq(field, value), eq(loginAttempts.succeeded, false), gt(loginAttempts.createdAt, since)),
    )
    .orderBy(desc(loginAttempts.createdAt))
    .limit(limit);

  if (failures.length < limit) return 0;
  const oldestCounted = failures[limit - 1] as { at: Date };
  const unlockAt = oldestCounted.at.getTime() + LOCKOUT_WINDOW_MS;
  return Math.max(1, Math.ceil((unlockAt - now.getTime()) / 1000));
}

/** Seconds until an IP may sign in again, or 0. See IP_USERNAME_LIMIT. */
async function ipLockedForSeconds(db: Db, ip: string, now: Date): Promise<number> {
  const windowStart = new Date(now.getTime() - LOCKOUT_WINDOW_MS);
  const [lastSuccess] = await db
    .select({ at: loginAttempts.createdAt })
    .from(loginAttempts)
    .where(
      and(
        eq(loginAttempts.ip, ip),
        eq(loginAttempts.succeeded, true),
        gt(loginAttempts.createdAt, windowStart),
      ),
    )
    .orderBy(desc(loginAttempts.createdAt))
    .limit(1);
  const since = lastSuccess ? lastSuccess.at : windowStart;

  const lastFailure = max(loginAttempts.createdAt);
  const names = await db
    .select({ username: loginAttempts.username, at: lastFailure })
    .from(loginAttempts)
    .where(
      and(
        eq(loginAttempts.ip, ip),
        eq(loginAttempts.succeeded, false),
        gt(loginAttempts.createdAt, since),
      ),
    )
    .groupBy(loginAttempts.username)
    .orderBy(desc(lastFailure))
    .limit(IP_USERNAME_LIMIT);

  if (names.length < IP_USERNAME_LIMIT) return 0;
  const oldestCounted = names[IP_USERNAME_LIMIT - 1]?.at as Date;
  const unlockAt = oldestCounted.getTime() + LOCKOUT_WINDOW_MS;
  return Math.max(1, Math.ceil((unlockAt - now.getTime()) / 1000));
}

export type LoginInput = {
  /** Username (or the email of the account), as typed. Case and surrounding blanks do not matter. */
  username: string;
  password: string;
  ip: string | null;
  userAgent: string | null;
  now: Date;
};

export type LoginResult = {
  user: SessionUser;
  token: string;
  sessionId: string;
};

/**
 * Signs a user in with a username and a password (R3.1: the second factor was removed, so the
 * password is the only secret; the passkey path in `passkeys.ts` is the optional alternative).
 *
 * Wrong username, wrong password and an inactive account all give the same INVALID_CREDENTIALS and
 * cost the same time (a dummy hash is verified when there is no user), so nothing tells whether a
 * username exists. Attempts are recorded outside any transaction so a failure is kept even though
 * it throws. Failures lock the username (and, across many usernames, the address); the moment a
 * streak reaches the limit an audit entry says so.
 */
export async function login(
  db: Db,
  input: LoginInput,
  context: Omit<RequestContext, 'actorUserId'>,
): Promise<LoginResult> {
  const identifier = input.username.trim().toLowerCase();
  const now = input.now;

  const waits = [await lockedForSeconds(db, 'username', identifier, USER_FAILURE_LIMIT, now)];
  if (input.ip) waits.push(await ipLockedForSeconds(db, input.ip, now));
  const wait = Math.max(...waits);
  if (wait > 0) {
    await writeAudit(
      db,
      { ...context, actorUserId: null },
      { action: 'auth.login_locked', entityType: 'user', after: { username: identifier } },
    );
    throw new AppError('ACCOUNT_LOCKED', { retryAfterSeconds: wait });
  }

  // the username is the sign in name; the email of an account is only a fallback
  const [byName] = await db.select().from(users).where(eq(users.username, identifier));
  const [byEmail] = byName
    ? [undefined]
    : await db.select().from(users).where(eq(users.email, identifier));
  const user = byName ?? byEmail;
  const usable = user?.isActive === true;
  const ok = await verifyPassword(usable ? user.passwordHash : await dummyHash(), input.password);

  const record = (succeeded: boolean) =>
    db.insert(loginAttempts).values({
      id: newId(),
      username: identifier,
      ip: input.ip,
      succeeded,
      createdAt: now,
    });

  if (!user || !usable || !ok) {
    await record(false);
    await writeAudit(
      db,
      { ...context, actorUserId: null },
      {
        action: 'auth.login_failed',
        entityType: 'user',
        entityId: user?.id ?? null,
        after: { username: identifier },
      },
    );
    // the failure that completes a streak is written down once, so a guessing run is easy to find
    const streakWait = await lockedForSeconds(db, 'username', identifier, USER_FAILURE_LIMIT, now);
    if (streakWait > 0) {
      await writeAudit(
        db,
        { ...context, actorUserId: null },
        {
          action: 'auth.login_streak',
          entityType: 'user',
          entityId: user?.id ?? null,
          after: { username: identifier, failures: USER_FAILURE_LIMIT },
        },
      );
    }
    throw new AppError('INVALID_CREDENTIALS');
  }

  const role = user.role as UserRole;
  await record(true);
  const session = await createSession(db, {
    userId: user.id,
    userAgent: input.userAgent,
    ip: input.ip,
    now,
  });
  await db.update(users).set({ lastLoginAt: now }).where(eq(users.id, user.id));
  await writeAudit(
    db,
    { ...context, actorUserId: user.id },
    { action: 'auth.login', entityType: 'session', entityId: session.sessionId },
  );
  // keep the attempts table small
  await db
    .delete(loginAttempts)
    .where(lt(loginAttempts.createdAt, new Date(now.getTime() - 24 * 60 * 60 * 1000)));

  return {
    token: session.token,
    sessionId: session.sessionId,
    user: {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role,
      mustChangePassword: user.mustChangePassword,
    },
  };
}
