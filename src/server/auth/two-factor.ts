import { and, eq, isNull } from 'drizzle-orm';
import QRCode from 'qrcode';
import { isStaffRole, type UserRole } from '@/domain/enums';
import { AppError } from '@/domain/errors';
import { BRAND } from '@/lib/brand';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db, Tx } from '../db/client';
import { newId } from '../db/ids';
import { recoveryCodes, users } from '../db/schema';
import { open, seal } from './secrets';
import { revokeAllSessions } from './sessions';
import {
  generateRecoveryCode,
  generateSecret,
  hashRecoveryCode,
  otpauthUri,
  RECOVERY_CODE_COUNT,
  verifyTotp,
} from './totp';
import { revokeAllTrustedDevices } from './trusted-devices';

const ISSUER = BRAND.name;

export type TotpSetup = {
  /** Base32 secret, for typing into the app by hand. */
  secret: string;
  /** otpauth:// link, for authenticator apps that open links. */
  uri: string;
  /** The QR code as a square grid of dark modules, drawn by the client as SVG. */
  modules: boolean[][];
};

function qrModules(text: string): boolean[][] {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const { size, data } = qr.modules;
  return Array.from({ length: size }, (_, row) =>
    Array.from({ length: size }, (_, col) => data[row * size + col] === 1),
  );
}

async function loadUser(db: Db | Tx, userId: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) throw new AppError('NOT_FOUND');
  return user;
}

async function replaceRecoveryCodes(tx: Tx, userId: string): Promise<string[]> {
  await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId));
  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, generateRecoveryCode);
  await tx
    .insert(recoveryCodes)
    .values(codes.map((code) => ({ id: newId(), userId, codeHash: hashRecoveryCode(code) })));
  return codes;
}

/**
 * Starts (or restarts) enrolment: makes a fresh secret and returns it for the QR code. The
 * secret is stored sealed but two factor stays off until a first code is confirmed, so an
 * abandoned enrolment locks nobody out. Refused while two factor is already on.
 */
export async function beginTotpSetup(
  db: Db,
  context: RequestContext,
  userId: string,
): Promise<TotpSetup> {
  const user = await loadUser(db, userId);
  if (!isStaffRole(user.role as UserRole)) throw new AppError('FORBIDDEN');
  if (user.totpEnabledAt !== null) throw new AppError('CONFLICT', { field: 'totp' });

  const secret = generateSecret();
  const uri = otpauthUri({ secret, account: user.username, issuer: ISSUER });
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ totpSecretEnc: seal(secret), totpLastStep: null, updatedAt: new Date() })
      .where(eq(users.id, userId));
    await writeAudit(tx, context, {
      action: 'auth.totp_setup_started',
      entityType: 'user',
      entityId: userId,
    });
  });
  return { secret, uri, modules: qrModules(uri) };
}

/** Confirms the first code, switches two factor on and returns the one time recovery codes. */
export async function confirmTotpSetup(
  db: Db,
  context: RequestContext,
  input: { userId: string; code: string; now: Date },
): Promise<{ recoveryCodes: string[] }> {
  const user = await loadUser(db, input.userId);
  if (user.totpEnabledAt !== null) throw new AppError('CONFLICT', { field: 'totp' });
  if (!user.totpSecretEnc) throw new AppError('CONFLICT', { field: 'totp_not_started' });

  const verdict = verifyTotp(open(user.totpSecretEnc), input.code, input.now.getTime(), null);
  if (!verdict.ok) throw new AppError('TOTP_INVALID');

  return db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ totpEnabledAt: input.now, totpLastStep: verdict.step, updatedAt: input.now })
      .where(eq(users.id, input.userId));
    const codes = await replaceRecoveryCodes(tx, input.userId);
    await writeAudit(tx, context, {
      action: 'auth.totp_enabled',
      entityType: 'user',
      entityId: input.userId,
    });
    return { recoveryCodes: codes };
  });
}

/** New recovery codes, replacing the old ones. Needs a current authenticator code. */
export async function regenerateRecoveryCodes(
  db: Db,
  context: RequestContext,
  input: { userId: string; code: string; now: Date },
): Promise<{ recoveryCodes: string[] }> {
  const user = await loadUser(db, input.userId);
  if (user.totpEnabledAt === null || !user.totpSecretEnc) {
    throw new AppError('CONFLICT', { field: 'totp_not_enabled' });
  }
  const verdict = verifyTotp(
    open(user.totpSecretEnc),
    input.code,
    input.now.getTime(),
    user.totpLastStep,
  );
  if (!verdict.ok) throw new AppError('TOTP_INVALID');
  return db.transaction(async (tx) => {
    await tx.update(users).set({ totpLastStep: verdict.step }).where(eq(users.id, input.userId));
    const codes = await replaceRecoveryCodes(tx, input.userId);
    await writeAudit(tx, context, {
      action: 'auth.recovery_codes_regenerated',
      entityType: 'user',
      entityId: input.userId,
    });
    return { recoveryCodes: codes };
  });
}

/** How many recovery codes the user still has. */
export async function unusedRecoveryCodes(db: Db | Tx, userId: string): Promise<number> {
  const rows = await db
    .select({ id: recoveryCodes.id })
    .from(recoveryCodes)
    .where(and(eq(recoveryCodes.userId, userId), isNull(recoveryCodes.usedAt)));
  return rows.length;
}

/**
 * Switches two factor off for a user who lost the phone and the recovery codes. The user is signed
 * out everywhere and must enrol again at the next sign in. Who may call this is decided by the
 * caller (a Manager through the API, the server operator through the CLI).
 */
export async function resetTwoFactor(
  tx: Tx,
  context: RequestContext,
  userId: string,
  now: Date,
): Promise<void> {
  await tx
    .update(users)
    .set({ totpSecretEnc: null, totpEnabledAt: null, totpLastStep: null, updatedAt: now })
    .where(eq(users.id, userId));
  await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId));
  await revokeAllSessions(tx, userId, now);
  await revokeAllTrustedDevices(tx, context, { userId, reason: 'two_factor_reset', now });
  await writeAudit(tx, context, {
    action: 'auth.totp_reset',
    entityType: 'user',
    entityId: userId,
  });
}
