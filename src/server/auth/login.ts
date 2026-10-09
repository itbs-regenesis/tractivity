import { and, desc, eq, gt, lt } from 'drizzle-orm';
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
/** Failures per IP inside the window that lock that IP (generous: a store shares one IP). */
export const IP_FAILURE_LIMIT = 20;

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

export type LoginInput = {
  username: string;
  password: string;
  ip: string | null;
  userAgent: string | null;
  now: Date;
};

export type LoginResult = { user: SessionUser; token: string; sessionId: string };

/**
 * Signs a user in. Wrong username, wrong password and an inactive account all give the same
 * INVALID_CREDENTIALS, and cost the same time (a dummy hash is verified when there is no user).
 * Attempts are recorded outside any transaction so a failure is kept even though it throws.
 */
export async function login(
  db: Db,
  input: LoginInput,
  context: Omit<RequestContext, 'actorUserId'>,
): Promise<LoginResult> {
  const username = input.username.trim().toLowerCase();
  const now = input.now;

  const waits = [await lockedForSeconds(db, 'username', username, USER_FAILURE_LIMIT, now)];
  if (input.ip) waits.push(await lockedForSeconds(db, 'ip', input.ip, IP_FAILURE_LIMIT, now));
  const wait = Math.max(...waits);
  if (wait > 0) {
    await writeAudit(
      db,
      { ...context, actorUserId: null },
      {
        action: 'auth.login_locked',
        entityType: 'user',
        after: { username },
      },
    );
    throw new AppError('ACCOUNT_LOCKED', { retryAfterSeconds: wait });
  }

  const [user] = await db.select().from(users).where(eq(users.username, username));
  const usable = user?.isActive === true;
  const ok = await verifyPassword(usable ? user.passwordHash : await dummyHash(), input.password);

  const record = (succeeded: boolean) =>
    db.insert(loginAttempts).values({
      id: newId(),
      username,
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
        after: { username },
      },
    );
    throw new AppError('INVALID_CREDENTIALS');
  }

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
    {
      action: 'auth.login',
      entityType: 'session',
      entityId: session.sessionId,
    },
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
      role: user.role as SessionUser['role'],
      mustChangePassword: user.mustChangePassword,
    },
  };
}
