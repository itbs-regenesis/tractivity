import { and, desc, eq, lt, or, type SQL } from 'drizzle-orm';
import type { AuditEntryDto } from '@/lib/api-schemas';
import type { Db } from '../db/client';
import { auditLog, users } from '../db/schema';
import { decodeCursor, encodeCursor } from '../http/cursor';

/** The audit log, newest first. Read only: nothing in the app can change or delete an entry. */
export async function listAudit(
  db: Db,
  options: {
    action?: string | undefined;
    entityType?: string | undefined;
    limit: number;
    cursor?: string | undefined;
  },
): Promise<{ items: AuditEntryDto[]; nextCursor: string | null }> {
  const conditions: SQL[] = [];
  if (options.action) conditions.push(eq(auditLog.action, options.action));
  if (options.entityType) conditions.push(eq(auditLog.entityType, options.entityType));
  if (options.cursor) {
    const [at, id] = decodeCursor(options.cursor, 2) as [string, string];
    const after = or(
      lt(auditLog.at, new Date(at)),
      and(eq(auditLog.at, new Date(at)), lt(auditLog.id, id)),
    );
    if (after) conditions.push(after);
  }
  const rows = await db
    .select({ entry: auditLog, actorName: users.fullName })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.actorUserId))
    .where(and(...conditions))
    .orderBy(desc(auditLog.at), desc(auditLog.id))
    .limit(options.limit + 1);
  const hasMore = rows.length > options.limit;
  const pageRows = hasMore ? rows.slice(0, options.limit) : rows;
  const last = pageRows[pageRows.length - 1];
  return {
    items: pageRows.map(({ entry, actorName }) => ({
      id: entry.id,
      at: entry.at.toISOString(),
      actorUserId: entry.actorUserId,
      actorName,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      before: entry.before,
      after: entry.after,
      reason: entry.reason,
    })),
    nextCursor: hasMore && last ? encodeCursor([last.entry.at.toISOString(), last.entry.id]) : null,
  };
}
