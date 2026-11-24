import { and, asc, count, eq, gt, ilike, ne, or, type SQL, sql } from 'drizzle-orm';
import type { UserRole } from '@/domain/enums';
import { AppError } from '@/domain/errors';
import { isReservedUsername, isValidUsername, normalizeUsername } from '@/domain/username';
import type { CredentialDto, UserDto } from '@/lib/api-schemas';
import { type RequestContext, writeAudit } from '../audit/audit';
import { revokeAllPasskeys, revokePasskeysAndSessions } from '../auth/passkeys';
import { generateTemporaryPassword, hashPassword } from '../auth/passwords';
import { revokeAllSessions } from '../auth/sessions';
import type { Db, Tx } from '../db/client';
import { PG_UNIQUE_VIOLATION, pgCode, pgConstraint } from '../db/errors';
import { newId } from '../db/ids';
import { baRegions, regions, users } from '../db/schema';
import { decodeCursor, encodeCursor } from '../http/cursor';
import { likePattern } from './search';

/** Who is acting. Passed explicitly so the role rules live in the service, not in the route. */
export type Actor = { id: string; role: UserRole };

type Row = {
  user: typeof users.$inferSelect;
  regionId: string | null;
  regionName: string | null;
};

export function toUserDto({ user, regionId, regionName }: Row): UserDto {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    role: user.role as UserRole,
    isActive: user.isActive,
    mustChangePassword: user.mustChangePassword,
    regionId,
    regionName,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
    isDummy: user.isDummy,
  };
}

const withRegion = (db: Db | Tx) =>
  db
    .select({ user: users, regionId: baRegions.regionId, regionName: regions.name })
    .from(users)
    .leftJoin(baRegions, eq(baRegions.baId, users.id))
    .leftJoin(regions, eq(regions.id, baRegions.regionId));

async function loadRow(db: Db | Tx, id: string): Promise<Row> {
  const [row] = await withRegion(db).where(eq(users.id, id));
  if (!row) throw new AppError('NOT_FOUND');
  return row;
}

/** What an audit record may say about a user: never the password hash or the 2FA secret. */
const auditView = (row: Row) => ({
  username: row.user.username,
  email: row.user.email,
  fullName: row.user.fullName,
  role: row.user.role,
  isActive: row.user.isActive,
  regionId: row.regionId,
});

/**
 * A Superadmin manages every account; a Manager every account except a Superadmin's; an SPV DA
 * accounts and nothing else.
 */
export function assertCanManage(actor: Actor, targetRole: UserRole): void {
  if (actor.role === 'SUPERADMIN') return;
  if (actor.role === 'MANAGER' && targetRole !== 'SUPERADMIN') return;
  if (actor.role === 'SPV' && targetRole === 'BA') return;
  throw new AppError('ROLE_NOT_ALLOWED');
}

export async function listUsers(
  db: Db,
  actor: Actor,
  options: {
    q?: string | undefined;
    role?: UserRole | undefined;
    regionId?: string | undefined;
    limit: number;
    cursor?: string | undefined;
  },
): Promise<{ items: UserDto[]; nextCursor: string | null }> {
  const conditions: SQL[] = [];
  // An SPV only ever sees DA accounts.
  if (actor.role === 'SPV') conditions.push(eq(users.role, 'BA'));
  // a Manager does not see the Superadmin accounts at all (D125)
  if (actor.role === 'MANAGER') conditions.push(ne(users.role, 'SUPERADMIN'));
  if (options.role) conditions.push(eq(users.role, options.role));
  if (options.regionId) conditions.push(eq(baRegions.regionId, options.regionId));
  if (options.q) {
    const pattern = likePattern(options.q);
    const match = or(ilike(users.username, pattern), ilike(users.fullName, pattern));
    if (match) conditions.push(match);
  }
  if (options.cursor) {
    const [username, id] = decodeCursor(options.cursor, 2) as [string, string];
    const after = or(
      gt(users.username, username),
      and(eq(users.username, username), gt(users.id, id)),
    );
    if (after) conditions.push(after);
  }
  const rows = await withRegion(db)
    .where(and(...conditions))
    .orderBy(asc(users.username), asc(users.id))
    .limit(options.limit + 1);
  const hasMore = rows.length > options.limit;
  const pageRows = hasMore ? rows.slice(0, options.limit) : rows;
  const last = pageRows[pageRows.length - 1];
  return {
    items: pageRows.map(toUserDto),
    nextCursor: hasMore && last ? encodeCursor([last.user.username, last.user.id]) : null,
  };
}

export async function getUser(db: Db, actor: Actor, id: string): Promise<UserDto> {
  const row = await loadRow(db, id);
  if (actor.role === 'SPV' && row.user.role !== 'BA') throw new AppError('NOT_FOUND');
  return toUserDto(row);
}

async function assertRegionExists(tx: Tx, regionId: string): Promise<void> {
  const [region] = await tx
    .select({ id: regions.id })
    .from(regions)
    .where(eq(regions.id, regionId));
  if (!region)
    throw new AppError('VALIDATION_FAILED', { fields: [{ path: 'regionId', message: 'unknown' }] });
}

async function setRegion(tx: Tx, baId: string, regionId: string): Promise<void> {
  await assertRegionExists(tx, regionId);
  await tx
    .insert(baRegions)
    .values({ baId, regionId })
    .onConflictDoUpdate({ target: baRegions.baId, set: { regionId } });
}

function conflictFrom(error: unknown): never {
  if (pgCode(error) === PG_UNIQUE_VIOLATION) {
    const constraint = pgConstraint(error) ?? '';
    throw new AppError('CONFLICT', { field: constraint.includes('email') ? 'email' : 'username' });
  }
  throw error;
}

/** Creates an account with a temporary password that must be changed at first sign in. */
export async function createUser(
  db: Db,
  context: RequestContext,
  actor: Actor,
  input: {
    username: string;
    fullName: string;
    email?: string | null | undefined;
    phone?: string | null | undefined;
    role: UserRole;
    regionId?: string | null | undefined;
  },
  extra: { isDummy?: boolean; password?: string; allowNoRegion?: boolean } = {},
): Promise<CredentialDto> {
  assertCanManage(actor, input.role);
  // a DA needs a region, except when a script adds one whose region is not known yet (the Manager
  // sets it on the Pengguna page; until then the DA sees "Wilayah belum diatur")
  if (input.role === 'BA' && !input.regionId && !extra.allowNoRegion) {
    throw new AppError('VALIDATION_FAILED', {
      fields: [{ path: 'regionId', message: 'required' }],
    });
  }
  const temporaryPassword = extra.password ?? generateTemporaryPassword(input.username);
  const passwordHash = await hashPassword(temporaryPassword);
  try {
    const row = await db.transaction(async (tx) => {
      const id = newId();
      await tx.insert(users).values({
        id,
        username: input.username,
        email: input.email ?? null,
        fullName: input.fullName,
        phone: input.phone ?? null,
        role: input.role,
        passwordHash,
        mustChangePassword: true,
        isDummy: extra.isDummy ?? false,
      });
      if (input.role === 'BA' && input.regionId) await setRegion(tx, id, input.regionId);
      const created = await loadRow(tx, id);
      await writeAudit(tx, context, {
        action: 'user.created',
        entityType: 'user',
        entityId: id,
        after: auditView(created),
      });
      return created;
    });
    return { user: toUserDto(row), temporaryPassword };
  } catch (error) {
    return conflictFrom(error);
  }
}

/** True when this user is the only active account left with its role (Manager or Superadmin). */
async function isLastActiveOfRole(tx: Tx, userId: string, role: UserRole): Promise<boolean> {
  const [{ n } = { n: 0 }] = await tx
    .select({ n: count() })
    .from(users)
    .where(and(eq(users.role, role), eq(users.isActive, true)));
  const [me] = await tx
    .select({ role: users.role, isActive: users.isActive })
    .from(users)
    .where(eq(users.id, userId));
  return me?.role === role && me.isActive && n <= 1;
}

/**
 * Edits an account. Deactivating it or changing its role signs it out everywhere. Nobody can
 * deactivate or demote their own account, and the last active Manager is protected.
 */
export async function updateUser(
  db: Db,
  context: RequestContext,
  actor: Actor,
  id: string,
  patch: {
    fullName?: string | undefined;
    email?: string | null | undefined;
    phone?: string | null | undefined;
    isActive?: boolean | undefined;
    role?: UserRole | undefined;
    regionId?: string | null | undefined;
  },
  now: Date,
): Promise<UserDto> {
  try {
    return await db.transaction(async (tx) => {
      const before = await loadRow(tx, id);
      const currentRole = before.user.role as UserRole;
      assertCanManage(actor, currentRole);
      const newRole = patch.role ?? currentRole;
      assertCanManage(actor, newRole); // an SPV can never hand out a higher role

      const self = actor.id === id;
      if (self && (patch.isActive === false || newRole !== currentRole)) {
        throw new AppError('FORBIDDEN');
      }
      for (const role of ['MANAGER', 'SUPERADMIN'] as const) {
        const losing = (patch.isActive === false || newRole !== role) && currentRole === role;
        if (losing && (await isLastActiveOfRole(tx, id, role))) {
          throw new AppError('CONFLICT', {
            field: role === 'MANAGER' ? 'last_manager' : 'last_superadmin',
          });
        }
      }

      const nextRegion = patch.regionId === undefined ? before.regionId : patch.regionId;
      if (newRole === 'BA' && !nextRegion) {
        throw new AppError('VALIDATION_FAILED', {
          fields: [{ path: 'regionId', message: 'required' }],
        });
      }

      const set: Partial<typeof users.$inferInsert> = { updatedAt: now };
      if (patch.fullName !== undefined) set.fullName = patch.fullName;
      if (patch.email !== undefined) set.email = patch.email;
      if (patch.phone !== undefined) set.phone = patch.phone;
      if (patch.isActive !== undefined) set.isActive = patch.isActive;
      if (patch.role !== undefined) set.role = patch.role;
      await tx.update(users).set(set).where(eq(users.id, id));

      if (newRole === 'BA' && nextRegion) await setRegion(tx, id, nextRegion);
      if (newRole !== 'BA' && currentRole === 'BA') {
        await tx.delete(baRegions).where(eq(baRegions.baId, id));
      }

      const privilegeChanged =
        (patch.isActive === false && before.user.isActive) || newRole !== currentRole;
      if (privilegeChanged) {
        await revokeAllSessions(tx, id, now);
      }

      const after = await loadRow(tx, id);
      await writeAudit(tx, context, {
        action: 'user.updated',
        entityType: 'user',
        entityId: id,
        before: auditView(before),
        after: { ...auditView(after), sessionsRevoked: privilegeChanged },
      });
      return toUserDto(after);
    });
  } catch (error) {
    return conflictFrom(error);
  }
}

/** Sets a new temporary password, forces a change at next sign in, signs the user out everywhere. */
export async function resetPassword(
  db: Db,
  context: RequestContext,
  actor: Actor,
  id: string,
  now: Date,
): Promise<CredentialDto> {
  const target = await loadRow(db, id);
  assertCanManage(actor, target.user.role as UserRole);
  const temporaryPassword = generateTemporaryPassword(target.user.username);
  const passwordHash = await hashPassword(temporaryPassword);
  return db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ passwordHash, mustChangePassword: true, updatedAt: now })
      .where(eq(users.id, id));
    await revokeAllSessions(tx, id, now);
    // a reset by a Manager or Superadmin also takes away every fingerprint and face sign in
    await revokeAllPasskeys(tx, context, id, 'password_reset', now);
    await writeAudit(tx, context, {
      action: 'user.password_reset',
      entityType: 'user',
      entityId: id,
    });
    return { user: toUserDto(await loadRow(tx, id)), temporaryPassword };
  });
}

/**
 * Revokes every fingerprint and face sign in of a user and ends their sessions (a lost phone).
 * Superadmin only, enforced at the route; a reason is required and kept in the audit log.
 */
export async function revokeUserPasskeys(
  db: Db,
  context: RequestContext,
  id: string,
  reason: string,
  now: Date,
): Promise<{ revoked: number }> {
  return db.transaction(async (tx) => {
    const [target] = await tx.select({ id: users.id }).from(users).where(eq(users.id, id));
    if (!target) throw new AppError('NOT_FOUND');
    const done = await revokePasskeysAndSessions(tx, context, id, reason, now);
    return { revoked: done.passkeys };
  });
}

/**
 * Changes the sign in name of an account (Superadmin only, R12). The account is the same one: it
 * keeps its id, its sales, its history and its passkeys (a passkey belongs to the user id, not to the
 * name), and every audit record and report refers to it by id. What changes is the name typed at
 * sign in, so every session of the account ends and the person signs in again with the new name.
 *
 * Refused: a name that is not valid (R3.3), a reserved name, the name the account already has, and a
 * name another account has (compared without regard to case). A reason is required and is kept in
 * the audit log together with the old and the new name.
 */
export async function changeUsername(
  db: Db,
  context: RequestContext,
  actor: { id: string; role: UserRole },
  targetId: string,
  input: { username: string; reason: string },
  now: Date,
): Promise<UserDto> {
  // the route already says Superadmin only; the rule is repeated here so no other caller can skip it
  if (actor.role !== 'SUPERADMIN') throw new AppError('ROLE_NOT_ALLOWED');
  const username = normalizeUsername(input.username);
  const reason = input.reason.trim();
  const fields = (message: string) =>
    new AppError('VALIDATION_FAILED', { fields: [{ path: 'username', message }] });
  if (reason.length < 3) {
    throw new AppError('VALIDATION_FAILED', { fields: [{ path: 'reason', message: 'required' }] });
  }
  if (!isValidUsername(username)) throw fields('bad_username');
  if (isReservedUsername(username)) throw fields('reserved_username');

  return db.transaction(async (tx) => {
    const [target] = await tx.select().from(users).where(eq(users.id, targetId)).for('update');
    if (!target) throw new AppError('NOT_FOUND');
    if (target.username === username) throw fields('unchanged');
    // case insensitive: stored names are lower case, but a name that differs only in case is the same name
    const [taken] = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(sql`lower(${users.username}) = ${username}`, ne(users.id, targetId)));
    if (taken) throw new AppError('CONFLICT', { field: 'username' });
    try {
      await tx.update(users).set({ username, updatedAt: now }).where(eq(users.id, targetId));
    } catch (error) {
      // two requests at once: the unique index decides
      if (pgCode(error) === PG_UNIQUE_VIOLATION) {
        throw new AppError('CONFLICT', { field: 'username' });
      }
      throw error;
    }
    const sessionsEnded = await revokeAllSessions(tx, targetId, now);
    await writeAudit(tx, context, {
      action: 'user.username_changed',
      entityType: 'user',
      entityId: targetId,
      before: { username: target.username },
      after: { username, sessionsRevoked: sessionsEnded },
      reason,
    });
    return toUserDto(await loadRow(tx, targetId));
  });
}
