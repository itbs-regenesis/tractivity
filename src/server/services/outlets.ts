import { and, asc, eq, gt, ilike, inArray, max, or, type SQL } from 'drizzle-orm';
import { AppError } from '@/domain/errors';
import type { OutletDto } from '@/lib/api-schemas';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db } from '../db/client';
import { PG_UNIQUE_VIOLATION, pgCode } from '../db/errors';
import { newId } from '../db/ids';
import { outletSessions, outlets } from '../db/schema';
import { decodeCursor, encodeCursor } from '../http/cursor';
import { likePattern } from './search';

type OutletRow = typeof outlets.$inferSelect;

export function toOutletDto(row: OutletRow, lastUsedAt: Date | null = null): OutletDto {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    city: row.city,
    address: row.address,
    isActive: row.isActive,
    stockInitialized: row.stockInitializedAt !== null,
    lastUsedAt: lastUsedAt ? lastUsedAt.toISOString() : null,
  };
}

export async function listOutlets(
  db: Db,
  options: {
    includeInactive: boolean;
    q?: string | undefined;
    limit: number;
    cursor?: string | undefined;
    /** When set, each outlet carries when this user last chose it. */
    forUserId?: string | undefined;
  },
): Promise<{ items: OutletDto[]; nextCursor: string | null }> {
  const conditions: SQL[] = [];
  if (!options.includeInactive) conditions.push(eq(outlets.isActive, true));
  if (options.q) {
    const pattern = likePattern(options.q);
    const match = or(
      ilike(outlets.name, pattern),
      ilike(outlets.code, pattern),
      ilike(outlets.city, pattern),
    );
    if (match) conditions.push(match);
  }
  if (options.cursor) {
    const [name, id] = decodeCursor(options.cursor, 2) as [string, string];
    const after = or(gt(outlets.name, name), and(eq(outlets.name, name), gt(outlets.id, id)));
    if (after) conditions.push(after);
  }

  const rows = await db
    .select()
    .from(outlets)
    .where(and(...conditions))
    .orderBy(asc(outlets.name), asc(outlets.id))
    .limit(options.limit + 1);
  const hasMore = rows.length > options.limit;
  const pageRows = hasMore ? rows.slice(0, options.limit) : rows;

  const lastUsed = new Map<string, Date>();
  if (options.forUserId && pageRows.length > 0) {
    const used = await db
      .select({ outletId: outletSessions.outletId, at: max(outletSessions.startedAt) })
      .from(outletSessions)
      .where(
        and(
          eq(outletSessions.userId, options.forUserId),
          inArray(
            outletSessions.outletId,
            pageRows.map((r) => r.id),
          ),
        ),
      )
      .groupBy(outletSessions.outletId);
    for (const row of used) if (row.at) lastUsed.set(row.outletId, row.at);
  }

  const last = pageRows[pageRows.length - 1];
  return {
    items: pageRows.map((row) => toOutletDto(row, lastUsed.get(row.id) ?? null)),
    nextCursor: hasMore && last ? encodeCursor([last.name, last.id]) : null,
  };
}

export async function createOutlet(
  db: Db,
  context: RequestContext,
  input: { code: string; name: string; city: string; address?: string | null | undefined },
): Promise<OutletDto> {
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(outlets)
        .values({
          id: newId(),
          code: input.code,
          name: input.name,
          city: input.city,
          address: input.address ?? null,
        })
        .returning();
      if (!row) throw new Error('insert returned no row');
      await writeAudit(tx, context, {
        action: 'outlet.created',
        entityType: 'outlet',
        entityId: row.id,
        after: { code: row.code, name: row.name, city: row.city },
      });
      return toOutletDto(row);
    });
  } catch (error) {
    if (pgCode(error) === PG_UNIQUE_VIOLATION) throw new AppError('CONFLICT', { field: 'code' });
    throw error;
  }
}

export async function updateOutlet(
  db: Db,
  context: RequestContext,
  id: string,
  patch: { name?: string; city?: string; address?: string | null; isActive?: boolean },
): Promise<OutletDto> {
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(outlets).where(eq(outlets.id, id)).for('update');
    if (!before) throw new AppError('NOT_FOUND');
    const [after] = await tx.update(outlets).set(patch).where(eq(outlets.id, id)).returning();
    if (!after) throw new AppError('NOT_FOUND');
    await writeAudit(tx, context, {
      action: 'outlet.updated',
      entityType: 'outlet',
      entityId: id,
      before: {
        name: before.name,
        city: before.city,
        address: before.address,
        isActive: before.isActive,
      },
      after: {
        name: after.name,
        city: after.city,
        address: after.address,
        isActive: after.isActive,
      },
    });
    return toOutletDto(after);
  });
}
