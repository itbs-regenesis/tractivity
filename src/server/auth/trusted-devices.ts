import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db, Tx } from '../db/client';
import { newId } from '../db/ids';
import { trustedDevices } from '../db/schema';
import { hashToken, newToken } from './sessions';

/** The cookie that holds the token of a trusted browser. It outlives the session on purpose. */
export const DEVICE_COOKIE = 'tractivity_device';
const DAY_MS = 24 * 60 * 60 * 1000;

export type TrustedDeviceInfo = {
  id: string;
  /** True for the browser that is asking. */
  current: boolean;
  userAgent: string | null;
  createdAt: Date;
  lastUsedAt: Date;
  expiresAt: Date;
};

/**
 * Remembers this browser for `days` days. The token goes to the browser in a cookie and only its
 * hash is kept. Call it only after a correct password AND a correct second factor.
 */
export async function trustDevice(
  db: Db | Tx,
  context: RequestContext,
  input: { userId: string; userAgent: string | null; days: number; now: Date },
): Promise<{ token: string; id: string }> {
  const token = newToken();
  const id = newId();
  await db.insert(trustedDevices).values({
    id,
    userId: input.userId,
    tokenHash: hashToken(token),
    userAgent: input.userAgent?.slice(0, 300) ?? null,
    lastUsedAt: input.now,
    expiresAt: new Date(input.now.getTime() + input.days * DAY_MS),
    createdAt: input.now,
  });
  await writeAudit(db, context, {
    action: 'auth.device_trusted',
    entityType: 'trusted_device',
    entityId: id,
    after: { days: input.days },
  });
  return { token, id };
}

/**
 * True when the token belongs to THIS user, has not been revoked or expired, and the feature is
 * on (days above 0). A token of another account never matches. Using it moves its last use.
 */
export async function checkTrustedDevice(
  db: Db | Tx,
  input: { userId: string; token: string | null; days: number; now: Date },
): Promise<boolean> {
  if (input.days <= 0 || !input.token) return false;
  const [device] = await db
    .select({ id: trustedDevices.id })
    .from(trustedDevices)
    .where(
      and(
        eq(trustedDevices.tokenHash, hashToken(input.token)),
        eq(trustedDevices.userId, input.userId),
        isNull(trustedDevices.revokedAt),
        gt(trustedDevices.expiresAt, input.now),
      ),
    );
  if (!device) return false;
  await db
    .update(trustedDevices)
    .set({ lastUsedAt: input.now })
    .where(eq(trustedDevices.id, device.id));
  return true;
}

export async function listTrustedDevices(
  db: Db | Tx,
  userId: string,
  now: Date,
  currentToken: string | null = null,
): Promise<TrustedDeviceInfo[]> {
  const currentHash = currentToken ? hashToken(currentToken) : null;
  const rows = await db
    .select({
      id: trustedDevices.id,
      tokenHash: trustedDevices.tokenHash,
      userAgent: trustedDevices.userAgent,
      createdAt: trustedDevices.createdAt,
      lastUsedAt: trustedDevices.lastUsedAt,
      expiresAt: trustedDevices.expiresAt,
    })
    .from(trustedDevices)
    .where(
      and(
        eq(trustedDevices.userId, userId),
        isNull(trustedDevices.revokedAt),
        gt(trustedDevices.expiresAt, now),
      ),
    )
    .orderBy(desc(trustedDevices.lastUsedAt));
  return rows.map(({ tokenHash, ...rest }) => ({ ...rest, current: tokenHash === currentHash }));
}

/** Switches one device off. Only the owner's own devices can be found. Returns false if none. */
export async function revokeTrustedDevice(
  db: Db | Tx,
  context: RequestContext,
  input: { userId: string; deviceId: string; now: Date },
): Promise<boolean> {
  const rows = await db
    .update(trustedDevices)
    .set({ revokedAt: input.now })
    .where(
      and(
        eq(trustedDevices.id, input.deviceId),
        eq(trustedDevices.userId, input.userId),
        isNull(trustedDevices.revokedAt),
      ),
    )
    .returning({ id: trustedDevices.id });
  if (rows.length === 0) return false;
  await writeAudit(db, context, {
    action: 'auth.device_revoked',
    entityType: 'trusted_device',
    entityId: input.deviceId,
    after: { reason: 'by_owner' },
  });
  return true;
}

/**
 * Switches off every trusted browser of a user, when what they vouched for is no longer true: the
 * password was reset or changed, two factor was reset, or the account was changed or switched off.
 */
export async function revokeAllTrustedDevices(
  db: Db | Tx,
  context: RequestContext,
  input: { userId: string; reason: string; now: Date },
): Promise<number> {
  const rows = await db
    .update(trustedDevices)
    .set({ revokedAt: input.now })
    .where(and(eq(trustedDevices.userId, input.userId), isNull(trustedDevices.revokedAt)))
    .returning({ id: trustedDevices.id });
  if (rows.length > 0) {
    await writeAudit(db, context, {
      action: 'auth.devices_revoked',
      entityType: 'user',
      entityId: input.userId,
      after: { count: rows.length, reason: input.reason },
    });
  }
  return rows.length;
}

export function readDeviceToken(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === DEVICE_COOKIE) return rest.join('=') || null;
  }
  return null;
}

export function deviceCookie(token: string, days: number, secure: boolean): string {
  return `${DEVICE_COOKIE}=${token}; Path=/; Max-Age=${days * 24 * 60 * 60}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}

export function clearedDeviceCookie(secure: boolean): string {
  return `${DEVICE_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}
