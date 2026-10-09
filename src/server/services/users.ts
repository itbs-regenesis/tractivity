import { and, asc, eq, gt, ilike, or, type SQL } from 'drizzle-orm';
import type { UserRole } from '@/domain/enums';
import { AppError } from '@/domain/errors';
import type { CredentialDto, UserDto } from '@/lib/api-schemas';
import { type RequestContext, writeAudit } from '../audit/audit';
import { generateTemporaryPassword, hashPassword } from '../auth/passwords';
import { revokeAllSessions } from '../auth/sessions';
import type { Db } from '../db/client';
import { PG_UNIQUE_VIOLATION, pgCode } from '../db/errors';
import { newId } from '../db/ids';
import { users } from '../db/schema';
import { decodeCursor, encodeCursor } from '../http/cursor';
import { likePattern } from './search';

type UserRow = typeof users.$inferSelect;

export function toUserDto(row: UserRow): UserDto {
  return {
    id: row.id,
    username: row.username,
    fullName: row.fullName,
    phone: row.phone,
    role: row.role as UserRole,
    isActive: row.isActive,
    mustChangePassword: row.mustChangePassword,
    lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** What an audit record may say about a user: never the password hash. */
const auditView = (row: UserRow) => ({
  username: row.username,
  fullName: row.fullName,
  role: row.role,
  isActive: row.isActive,
});

export async function listUsers(
  db: Db,
  options: { q?: string | undefined; limit: number; cursor?: string | undefined },
): Promise<{ items: UserDto[]; nextCursor: string | null }> {
  const conditions: SQL[] = [];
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
  const rows = await db
    .select()
    .from(users)
    .where(and(...conditions))
    .orderBy(asc(users.username), asc(users.id))
    .limit(options.limit + 1);
  const hasMore = rows.length > options.limit;
  const pageRows = hasMore ? rows.slice(0, options.limit) : rows;
  const last = pageRows[pageRows.length - 1];
  return {
    items: pageRows.map(toUserDto),
    nextCursor: hasMore && last ? encodeCursor([last.username, last.id]) : null,
  };
}

/** Creates an account with a temporary password that must be changed at first sign in. */
export async function createUser(
  db: Db,
  context: RequestContext,
  input: { username: string; fullName: string; phone?: string | null | undefined; role: UserRole },
): Promise<CredentialDto> {
  const temporaryPassword = generateTemporaryPassword(input.username);
  const passwordHash = await hashPassword(temporaryPassword);
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(users)
        .values({
          id: newId(),
          username: input.username,
          fullName: input.fullName,
          phone: input.phone ?? null,
          role: input.role,
          passwordHash,
          mustChangePassword: true,
        })
        .returning();
      if (!row) throw new Error('insert returned no row');
      await writeAudit(tx, context, {
        action: 'user.created',
        entityType: 'user',
        entityId: row.id,
        after: auditView(row),
      });
      return { user: toUserDto(row), temporaryPassword };
    });
  } catch (error) {
    if (pgCode(error) === PG_UNIQUE_VIOLATION)
      throw new AppError('CONFLICT', { field: 'username' });
    throw error;
  }
}

/**
 * Edits an account. Deactivating it or changing its role signs it out everywhere (sessions are
 * rotated on privilege change). A supervisor cannot lock themselves out by deactivating or
 * demoting their own account.
 */
export async function updateUser(
  db: Db,
  context: RequestContext,
  id: string,
  patch: { fullName?: string; phone?: string | null; isActive?: boolean; role?: UserRole },
  now: Date,
): Promise<UserDto> {
  const self = context.actorUserId === id;
  if (self && (patch.isActive === false || (patch.role !== undefined && patch.role !== 'spv'))) {
    throw new AppError('FORBIDDEN');
  }
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(users).where(eq(users.id, id)).for('update');
    if (!before) throw new AppError('NOT_FOUND');
    const [after] = await tx.update(users).set(patch).where(eq(users.id, id)).returning();
    if (!after) throw new AppError('NOT_FOUND');

    const privilegeChanged =
      (patch.isActive === false && before.isActive) ||
      (patch.role !== undefined && patch.role !== before.role);
    if (privilegeChanged) await revokeAllSessions(tx, id, now);

    await writeAudit(tx, context, {
      action: 'user.updated',
      entityType: 'user',
      entityId: id,
      before: auditView(before),
      after: { ...auditView(after), sessionsRevoked: privilegeChanged },
    });
    return toUserDto(after);
  });
}

/** Sets a new temporary password, forces a change at next sign in, signs the user out everywhere. */
export async function resetPassword(
  db: Db,
  context: RequestContext,
  id: string,
  now: Date,
): Promise<CredentialDto> {
  const [target] = await db.select().from(users).where(eq(users.id, id));
  if (!target) throw new AppError('NOT_FOUND');
  const temporaryPassword = generateTemporaryPassword(target.username);
  const passwordHash = await hashPassword(temporaryPassword);
  return db.transaction(async (tx) => {
    const [after] = await tx
      .update(users)
      .set({ passwordHash, mustChangePassword: true })
      .where(eq(users.id, id))
      .returning();
    if (!after) throw new AppError('NOT_FOUND');
    await revokeAllSessions(tx, id, now);
    await writeAudit(tx, context, {
      action: 'user.password_reset',
      entityType: 'user',
      entityId: id,
    });
    return { user: toUserDto(after), temporaryPassword };
  });
}
