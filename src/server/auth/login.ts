import { and, desc, eq, gt, isNull, lt, max, or } from 'drizzle-orm';
import { isStaffRole, type UserRole } from '@/domain/enums';
import { AppError } from '@/domain/errors';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db } from '../db/client';
import { newId } from '../db/ids';
import { loginAttempts, recoveryCodes, users } from '../db/schema';
import { getSettings } from '../services/settings';
import { dummyHash, verifyPassword } from './passwords';
import { open } from './secrets';
import { createSession, type SessionUser } from './sessions';
import { hashRecoveryCode, verifyTotp } from './totp';
import { checkTrustedDevice, trustDevice } from './trusted-devices';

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
  /** Username or email, as typed. */
  username: string;
  password: string;
  /** One time code from the authenticator app, or a recovery code. Needed for Manager and SPV. */
  code?: string | undefined;
  /** Remember this browser so the next sign in skips the code. Only honoured after a TOTP code. */
  rememberDevice?: boolean | undefined;
  /** The token from the trusted device cookie, if the browser sent one. */
  deviceToken?: string | null | undefined;
  ip: string | null;
  userAgent: string | null;
  now: Date;
};

export type LoginResult = {
  user: SessionUser;
  token: string;
  sessionId: string;
  /** Set when this browser was just remembered: the cookie value and for how many days. */
  trustedDevice?: { token: string; days: number };
};

/** A six digit code is a TOTP code; anything else is tried as a recovery code. */
const looksLikeTotp = (code: string): boolean => /^\d{6}$/.test(code.replace(/\s/g, ''));

/**
 * Signs a user in. Wrong username, wrong password and an inactive account all give the same
 * INVALID_CREDENTIALS, and cost the same time (a dummy hash is verified when there is no user).
 * Attempts are recorded outside any transaction so a failure is kept even though it throws.
 *
 * Manager and SPV accounts with two factor on must also give a code: without one the call fails
 * with TOTP_REQUIRED after the password was right (no failure is counted), a wrong code counts as
 * a failed attempt like a wrong password.
 *
 * A browser remembered earlier (trusted device cookie, valid for THIS user, feature on) skips the
 * code. The password is always checked. A device is remembered only when the person asks for it
 * and gave a real TOTP code (a recovery code means the phone may be lost, so it never does).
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

  const [user] = await db
    .select()
    .from(users)
    .where(or(eq(users.username, identifier), eq(users.email, identifier)));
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
    throw new AppError('INVALID_CREDENTIALS');
  }

  const role = user.role as UserRole;
  let remember: { token: string; days: number } | undefined;
  if (isStaffRole(role) && user.totpEnabledAt !== null && user.totpSecretEnc !== null) {
    const code = input.code?.trim() ?? '';
    const { trusted_device_days: deviceDays } = await getSettings(db);
    const trusted =
      code === '' &&
      (await checkTrustedDevice(db, {
        userId: user.id,
        token: input.deviceToken ?? null,
        days: deviceDays,
        now,
      }));
    if (code === '' && !trusted) {
      throw new AppError('TOTP_REQUIRED', { trustedDeviceDays: deviceDays });
    }

    if (!trusted) {
      let accepted = false;
      let viaTotp = false;
      if (looksLikeTotp(code)) {
        const verdict = verifyTotp(
          open(user.totpSecretEnc),
          code,
          now.getTime(),
          user.totpLastStep,
        );
        if (verdict.ok) {
          accepted = true;
          viaTotp = true;
          await db.update(users).set({ totpLastStep: verdict.step }).where(eq(users.id, user.id));
        }
      } else {
        const used = await db
          .update(recoveryCodes)
          .set({ usedAt: now })
          .where(
            and(
              eq(recoveryCodes.userId, user.id),
              eq(recoveryCodes.codeHash, hashRecoveryCode(code)),
              isNull(recoveryCodes.usedAt),
            ),
          )
          .returning({ id: recoveryCodes.id });
        if (used.length > 0) {
          accepted = true;
          await writeAudit(
            db,
            { ...context, actorUserId: user.id },
            { action: 'auth.recovery_code_used', entityType: 'user', entityId: user.id },
          );
        }
      }
      if (!accepted) {
        await record(false);
        await writeAudit(
          db,
          { ...context, actorUserId: null },
          {
            action: 'auth.totp_failed',
            entityType: 'user',
            entityId: user.id,
            after: { username: identifier },
          },
        );
        throw new AppError('TOTP_INVALID');
      }
      if (viaTotp && input.rememberDevice === true && deviceDays > 0) {
        const device = await trustDevice(
          db,
          { ...context, actorUserId: user.id },
          { userId: user.id, userAgent: input.userAgent, days: deviceDays, now },
        );
        remember = { token: device.token, days: deviceDays };
      }
    }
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
    { action: 'auth.login', entityType: 'session', entityId: session.sessionId },
  );
  // keep the attempts table small
  await db
    .delete(loginAttempts)
    .where(lt(loginAttempts.createdAt, new Date(now.getTime() - 24 * 60 * 60 * 1000)));

  return {
    token: session.token,
    sessionId: session.sessionId,
    ...(remember && { trustedDevice: remember }),
    user: {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role,
      mustChangePassword: user.mustChangePassword,
      totpEnabled: user.totpEnabledAt !== null,
      needsTotpSetup: isStaffRole(role) && user.totpEnabledAt === null,
    },
  };
}
