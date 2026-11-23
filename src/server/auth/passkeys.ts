/**
 * Sign in with a fingerprint or face (WebAuthn platform authenticators, R3.2). Optional: the
 * password always keeps working. The server keeps only the public key of each credential; the
 * private key never leaves the person's device.
 *
 * Both ceremonies (registering a device, signing in) use a challenge the server hands out first. It
 * is stored (webauthn_challenges), lives five minutes and can be used once. The relying party id and
 * the origin come from APP_URL; when the browser is on a different address the server refuses and
 * says why in its log instead of failing in a way nobody can read.
 */
import {
  type AuthenticationResponseJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { and, asc, eq, gt, isNull } from 'drizzle-orm';
import type { UserRole } from '@/domain/enums';
import { AppError } from '@/domain/errors';
import { BRAND } from '@/lib/brand';
import { type RequestContext, writeAudit } from '../audit/audit';
import { getConfig } from '../config';
import type { Db, Tx } from '../db/client';
import { newId } from '../db/ids';
import { passkeys, users, webauthnChallenges } from '../db/schema';
import { getLogger } from '../logger';
import { createSession, revokeAllSessions, type SessionUser } from './sessions';

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const MAX_LABEL = 60;

export type WebauthnConfig = { rpID: string; origin: string; rpName: string };

/** Where this installation lives, from APP_URL. localhost is allowed over plain http (development). */
export function webauthnConfig(appUrl: string = getConfig().APP_URL): WebauthnConfig {
  const url = new URL(appUrl);
  return { rpID: url.hostname, origin: url.origin, rpName: BRAND.name };
}

/**
 * The browser must be on the address the server is configured for. Where the Origin header is
 * present and different, passkeys are refused with a clear log line (fail closed).
 */
export function assertPasskeyOrigin(originHeader: string | null, config = webauthnConfig()): void {
  if (originHeader !== null && originHeader !== config.origin) {
    getLogger().warn(
      { expected: config.origin, got: originHeader },
      'passkeys refused: the request origin does not match APP_URL',
    );
    throw new AppError('PASSKEY_UNAVAILABLE');
  }
  const secure = config.origin.startsWith('https://') || config.rpID === 'localhost';
  if (!secure) {
    getLogger().warn(
      { origin: config.origin },
      'passkeys refused: they need https (or localhost in development)',
    );
    throw new AppError('PASSKEY_UNAVAILABLE');
  }
}

const toBase64Url = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64url');
const fromBase64Url = (text: string): Uint8Array<ArrayBuffer> => {
  const buffer = Buffer.from(text, 'base64url');
  const copy = new Uint8Array(new ArrayBuffer(buffer.length));
  copy.set(buffer);
  return copy;
};

async function storeChallenge(
  db: Db | Tx,
  input: { challenge: string; purpose: 'register' | 'login'; userId: string | null; now: Date },
): Promise<void> {
  await db.insert(webauthnChallenges).values({
    id: newId(),
    challenge: input.challenge,
    purpose: input.purpose,
    userId: input.userId,
    expiresAt: new Date(input.now.getTime() + CHALLENGE_TTL_MS),
    createdAt: input.now,
  });
}

/** Takes a challenge for one use: it must exist, match the purpose and person, be unused and fresh. */
async function consumeChallenge(
  db: Db | Tx,
  input: { challenge: string; purpose: 'register' | 'login'; userId: string | null; now: Date },
): Promise<boolean> {
  const taken = await db
    .update(webauthnChallenges)
    .set({ usedAt: input.now })
    .where(
      and(
        eq(webauthnChallenges.challenge, input.challenge),
        eq(webauthnChallenges.purpose, input.purpose),
        input.userId === null
          ? isNull(webauthnChallenges.userId)
          : eq(webauthnChallenges.userId, input.userId),
        isNull(webauthnChallenges.usedAt),
        gt(webauthnChallenges.expiresAt, input.now),
      ),
    )
    .returning({ id: webauthnChallenges.id });
  return taken.length > 0;
}

export type PasskeyDto = {
  id: string;
  deviceLabel: string;
  deviceType: string;
  transports: string[];
  createdAt: Date;
  lastUsedAt: Date | null;
};

/** The passkeys a person has not revoked, oldest first. */
export async function listPasskeys(db: Db | Tx, userId: string): Promise<PasskeyDto[]> {
  const rows = await db
    .select()
    .from(passkeys)
    .where(and(eq(passkeys.userId, userId), isNull(passkeys.revokedAt)))
    .orderBy(asc(passkeys.createdAt));
  return rows.map((row) => ({
    id: row.id,
    deviceLabel: row.deviceLabel,
    deviceType: row.deviceType,
    transports: row.transports,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
  }));
}

/** The options the browser needs to register this device. Requires a platform authenticator with user verification. */
export async function registrationOptions(
  db: Db,
  user: Pick<SessionUser, 'id' | 'username' | 'fullName'>,
  now: Date,
): Promise<PublicKeyCredentialCreationOptionsJSON> {
  const config = webauthnConfig();
  const existing = await db
    .select({ credentialId: passkeys.credentialId, transports: passkeys.transports })
    .from(passkeys)
    .where(and(eq(passkeys.userId, user.id), isNull(passkeys.revokedAt)));
  const options = await generateRegistrationOptions({
    rpName: config.rpName,
    rpID: config.rpID,
    userName: user.username,
    userDisplayName: user.fullName,
    userID: new TextEncoder().encode(user.id),
    attestationType: 'none',
    excludeCredentials: existing.map((p) => ({ id: p.credentialId, transports: p.transports })),
    authenticatorSelection: {
      authenticatorAttachment: 'platform',
      residentKey: 'required',
      userVerification: 'required',
    },
  });
  await storeChallenge(db, {
    challenge: options.challenge,
    purpose: 'register',
    userId: user.id,
    now,
  });
  return options;
}

export async function registerPasskey(
  db: Db,
  context: RequestContext,
  user: Pick<SessionUser, 'id'>,
  input: { response: RegistrationResponseJSON; label: string; now: Date },
): Promise<PasskeyDto> {
  const config = webauthnConfig();
  const label = input.label.trim().slice(0, MAX_LABEL);
  if (label.length < 2) {
    throw new AppError('VALIDATION_FAILED', { fields: [{ path: 'label', message: 'too_short' }] });
  }
  let verification: Awaited<ReturnType<typeof verifyRegistrationResponse>>;
  try {
    verification = await verifyRegistrationResponse({
      response: input.response,
      expectedChallenge: (challenge) =>
        consumeChallenge(db, { challenge, purpose: 'register', userId: user.id, now: input.now }),
      expectedOrigin: config.origin,
      expectedRPID: config.rpID,
      requireUserVerification: true,
    });
  } catch (error) {
    getLogger().info({ err: String(error) }, 'passkey registration was not accepted');
    throw new AppError('PASSKEY_INVALID');
  }
  if (!verification.verified) throw new AppError('PASSKEY_INVALID');
  const { credential, credentialDeviceType } = verification.registrationInfo;

  return db.transaction(async (tx) => {
    const id = newId();
    try {
      await tx.insert(passkeys).values({
        id,
        userId: user.id,
        credentialId: credential.id,
        publicKey: toBase64Url(credential.publicKey),
        counter: credential.counter,
        transports: credential.transports ?? [],
        deviceLabel: label,
        deviceType: credentialDeviceType,
        createdAt: input.now,
      });
    } catch {
      // the same credential registered twice
      throw new AppError('CONFLICT', { field: 'passkey' });
    }
    await writeAudit(tx, context, {
      action: 'passkey.registered',
      entityType: 'passkey',
      entityId: id,
      after: { userId: user.id, deviceLabel: label, deviceType: credentialDeviceType },
    });
    return {
      id,
      deviceLabel: label,
      deviceType: credentialDeviceType,
      transports: credential.transports ?? [],
      createdAt: input.now,
      lastUsedAt: null,
    };
  });
}

/** Revokes one passkey of the signed in person. Returns false when it is not theirs or already revoked. */
export async function revokePasskey(
  db: Db,
  context: RequestContext,
  userId: string,
  passkeyId: string,
  now: Date,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const revoked = await tx
      .update(passkeys)
      .set({ revokedAt: now })
      .where(
        and(eq(passkeys.id, passkeyId), eq(passkeys.userId, userId), isNull(passkeys.revokedAt)),
      )
      .returning({ id: passkeys.id, deviceLabel: passkeys.deviceLabel });
    const row = revoked[0];
    if (!row) return false;
    await writeAudit(tx, context, {
      action: 'passkey.revoked',
      entityType: 'passkey',
      entityId: row.id,
      after: { userId, deviceLabel: row.deviceLabel },
    });
    return true;
  });
}

/** Revokes every passkey of a person (a lost phone, or a password reset by a Manager). Returns how many. */
export async function revokeAllPasskeys(
  db: Db | Tx,
  context: RequestContext,
  userId: string,
  reason: string,
  now: Date,
): Promise<number> {
  const revoked = await db
    .update(passkeys)
    .set({ revokedAt: now })
    .where(and(eq(passkeys.userId, userId), isNull(passkeys.revokedAt)))
    .returning({ id: passkeys.id });
  if (revoked.length > 0) {
    await writeAudit(db, context, {
      action: 'passkey.revoked_all',
      entityType: 'user',
      entityId: userId,
      after: { count: revoked.length },
      reason,
    });
  }
  return revoked.length;
}

/** The options for a sign in: no account is named, the device offers the credentials it holds. */
export async function authenticationOptions(
  db: Db,
  now: Date,
): Promise<PublicKeyCredentialRequestOptionsJSON> {
  const config = webauthnConfig();
  const options = await generateAuthenticationOptions({
    rpID: config.rpID,
    userVerification: 'required',
  });
  await storeChallenge(db, { challenge: options.challenge, purpose: 'login', userId: null, now });
  return options;
}

export type PasskeyLoginResult = { user: SessionUser; token: string; sessionId: string };

/**
 * Checks the answer of the device and, when it is right, opens a session exactly like the password
 * sign in does. Every failure gives the same PASSKEY_INVALID, so the answer does not tell whether a
 * credential exists. A signature counter that does not grow (when it ever was above zero) is a
 * possible clone and is refused.
 */
export async function loginWithPasskey(
  db: Db,
  context: Omit<RequestContext, 'actorUserId'>,
  input: {
    response: AuthenticationResponseJSON;
    ip: string | null;
    userAgent: string | null;
    now: Date;
  },
): Promise<PasskeyLoginResult> {
  const config = webauthnConfig();
  const fail = async (why: string, userId: string | null): Promise<never> => {
    await writeAudit(
      db,
      { ...context, actorUserId: null },
      { action: 'auth.passkey_failed', entityType: 'user', entityId: userId, after: { why } },
    );
    throw new AppError('PASSKEY_INVALID');
  };

  const [found] = await db
    .select({ passkey: passkeys, user: users })
    .from(passkeys)
    .innerJoin(users, eq(users.id, passkeys.userId))
    .where(and(eq(passkeys.credentialId, input.response.id), isNull(passkeys.revokedAt)));
  if (!found?.user.isActive) return fail('unknown_or_inactive', found?.user.id ?? null);

  let verification: Awaited<ReturnType<typeof verifyAuthenticationResponse>>;
  try {
    verification = await verifyAuthenticationResponse({
      response: input.response,
      expectedChallenge: (challenge) =>
        consumeChallenge(db, { challenge, purpose: 'login', userId: null, now: input.now }),
      expectedOrigin: config.origin,
      expectedRPID: config.rpID,
      requireUserVerification: true,
      credential: {
        id: found.passkey.credentialId,
        publicKey: fromBase64Url(found.passkey.publicKey),
        counter: found.passkey.counter,
        transports: found.passkey.transports,
      },
    });
  } catch (error) {
    getLogger().info({ err: String(error) }, 'passkey sign in was not accepted');
    return fail('verification_error', found.user.id);
  }
  if (!verification.verified) return fail('not_verified', found.user.id);

  const newCounter = verification.authenticationInfo.newCounter;
  if (found.passkey.counter > 0 && newCounter <= found.passkey.counter) {
    return fail('counter_did_not_grow', found.user.id);
  }

  await db
    .update(passkeys)
    .set({ counter: newCounter, lastUsedAt: input.now })
    .where(eq(passkeys.id, found.passkey.id));
  const session = await createSession(db, {
    userId: found.user.id,
    userAgent: input.userAgent,
    ip: input.ip,
    now: input.now,
  });
  await db.update(users).set({ lastLoginAt: input.now }).where(eq(users.id, found.user.id));
  await writeAudit(
    db,
    { ...context, actorUserId: found.user.id },
    {
      action: 'auth.passkey_login',
      entityType: 'session',
      entityId: session.sessionId,
      after: { passkeyId: found.passkey.id },
    },
  );
  return {
    token: session.token,
    sessionId: session.sessionId,
    user: {
      id: found.user.id,
      username: found.user.username,
      fullName: found.user.fullName,
      role: found.user.role as UserRole,
      mustChangePassword: found.user.mustChangePassword,
    },
  };
}

/** A password reset by a Manager or Superadmin also revokes the passkeys and every session of that person. */
export async function revokePasskeysAndSessions(
  db: Db | Tx,
  context: RequestContext,
  userId: string,
  reason: string,
  now: Date,
): Promise<{ passkeys: number; sessions: number }> {
  const passkeyCount = await revokeAllPasskeys(db, context, userId, reason, now);
  const sessionCount = await revokeAllSessions(db, userId, now);
  return { passkeys: passkeyCount, sessions: sessionCount };
}
