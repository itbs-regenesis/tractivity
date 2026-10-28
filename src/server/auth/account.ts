import { eq } from 'drizzle-orm';
import { AppError } from '@/domain/errors';
import { checkPassword } from '@/domain/password';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db } from '../db/client';
import { users } from '../db/schema';
import { hashPassword, verifyPassword } from './passwords';
import { revokeAllSessions, revokeSession } from './sessions';
import { revokeAllTrustedDevices } from './trusted-devices';

export async function logout(
  db: Db,
  context: RequestContext,
  sessionId: string,
  now: Date,
): Promise<void> {
  const userId = context.actorUserId;
  if (!userId) return;
  await db.transaction(async (tx) => {
    await revokeSession(tx, userId, sessionId, now);
    await writeAudit(tx, context, {
      action: 'auth.logout',
      entityType: 'session',
      entityId: sessionId,
    });
  });
}

/**
 * Changes the signed in user's own password. Needs the current one (also for the forced change
 * after a temporary password). Every other device is signed out; this one stays.
 */
export async function changePassword(
  db: Db,
  context: RequestContext,
  input: { sessionId: string; currentPassword: string; newPassword: string; now: Date },
): Promise<void> {
  const userId = context.actorUserId;
  if (!userId) throw new AppError('UNAUTHENTICATED');

  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) throw new AppError('UNAUTHENTICATED');

  if (!(await verifyPassword(user.passwordHash, input.currentPassword))) {
    await writeAudit(db, context, {
      action: 'auth.password_change_failed',
      entityType: 'user',
      entityId: userId,
    });
    throw new AppError('INVALID_CREDENTIALS');
  }
  const problem = checkPassword(input.newPassword, user.username);
  if (problem) throw new AppError('WEAK_PASSWORD', { reason: problem });
  if (input.newPassword === input.currentPassword) {
    throw new AppError('WEAK_PASSWORD', { reason: 'same_as_current' });
  }

  const passwordHash = await hashPassword(input.newPassword);
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ passwordHash, mustChangePassword: false })
      .where(eq(users.id, userId));
    const revoked = await revokeAllSessions(tx, userId, input.now, input.sessionId);
    await revokeAllTrustedDevices(tx, context, {
      userId,
      reason: 'password_changed',
      now: input.now,
    });
    await writeAudit(tx, context, {
      action: 'auth.password_changed',
      entityType: 'user',
      entityId: userId,
      after: { otherSessionsRevoked: revoked },
    });
  });
}
