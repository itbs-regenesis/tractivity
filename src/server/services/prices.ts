import { and, asc, eq, gt, or, type SQL } from 'drizzle-orm';
import { AppError } from '@/domain/errors';
import type { PriceDto } from '@/lib/api-schemas';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db } from '../db/client';
import { PG_EXCLUSION_VIOLATION, PG_FOREIGN_KEY_VIOLATION, pgCode } from '../db/errors';
import { newId } from '../db/ids';
import { outletPrices } from '../db/schema';
import { decodeCursor, encodeCursor } from '../http/cursor';

type PriceRow = typeof outletPrices.$inferSelect;

export function toPriceDto(row: PriceRow): PriceDto {
  return {
    id: row.id,
    outletId: row.outletId,
    productId: row.productId,
    price: row.price,
    validFrom: row.validFrom.toISOString(),
    validTo: row.validTo ? row.validTo.toISOString() : null,
  };
}

export async function listPrices(
  db: Db,
  options: {
    outletId?: string | undefined;
    productId?: string | undefined;
    limit: number;
    cursor?: string | undefined;
  },
): Promise<{ items: PriceDto[]; nextCursor: string | null }> {
  const conditions: SQL[] = [];
  if (options.outletId) conditions.push(eq(outletPrices.outletId, options.outletId));
  if (options.productId) conditions.push(eq(outletPrices.productId, options.productId));
  if (options.cursor) {
    const [from, id] = decodeCursor(options.cursor, 2) as [string, string];
    const after = or(
      gt(outletPrices.validFrom, new Date(from)),
      and(eq(outletPrices.validFrom, new Date(from)), gt(outletPrices.id, id)),
    );
    if (after) conditions.push(after);
  }
  const rows = await db
    .select()
    .from(outletPrices)
    .where(and(...conditions))
    .orderBy(asc(outletPrices.validFrom), asc(outletPrices.id))
    .limit(options.limit + 1);
  const hasMore = rows.length > options.limit;
  const pageRows = hasMore ? rows.slice(0, options.limit) : rows;
  const last = pageRows[pageRows.length - 1];
  return {
    items: pageRows.map(toPriceDto),
    nextCursor: hasMore && last ? encodeCursor([last.validFrom.toISOString(), last.id]) : null,
  };
}

function mapError(error: unknown): unknown {
  const code = pgCode(error);
  if (code === PG_EXCLUSION_VIOLATION) return new AppError('CONFLICT', { reason: 'overlap' });
  if (code === PG_FOREIGN_KEY_VIOLATION) return new AppError('NOT_FOUND');
  return error;
}

export async function createPrice(
  db: Db,
  context: RequestContext,
  input: {
    outletId: string;
    productId: string;
    price: number;
    validFrom: string;
    validTo?: string | null | undefined;
  },
): Promise<PriceDto> {
  const validFrom = new Date(input.validFrom);
  const validTo = input.validTo ? new Date(input.validTo) : null;
  if (validTo && validTo.getTime() <= validFrom.getTime()) {
    throw new AppError('VALIDATION_FAILED', {
      fields: [{ path: 'validTo', message: 'before_start' }],
    });
  }
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(outletPrices)
        .values({
          id: newId(),
          outletId: input.outletId,
          productId: input.productId,
          price: input.price,
          validFrom,
          validTo,
        })
        .returning();
      if (!row) throw new Error('insert returned no row');
      await writeAudit(tx, context, {
        action: 'outlet_price.created',
        entityType: 'outlet_price',
        entityId: row.id,
        after: toPriceDto(row),
      });
      return toPriceDto(row);
    });
  } catch (error) {
    throw mapError(error);
  }
}

/** Ends (or reopens) a price range. The price and start of a range never change: add a new one. */
export async function setPriceEnd(
  db: Db,
  context: RequestContext,
  id: string,
  validToText: string | null,
): Promise<PriceDto> {
  const validTo = validToText ? new Date(validToText) : null;
  try {
    return await db.transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(outletPrices)
        .where(eq(outletPrices.id, id))
        .for('update');
      if (!before) throw new AppError('NOT_FOUND');
      if (validTo && validTo.getTime() <= before.validFrom.getTime()) {
        throw new AppError('VALIDATION_FAILED', {
          fields: [{ path: 'validTo', message: 'before_start' }],
        });
      }
      const [after] = await tx
        .update(outletPrices)
        .set({ validTo })
        .where(eq(outletPrices.id, id))
        .returning();
      if (!after) throw new AppError('NOT_FOUND');
      await writeAudit(tx, context, {
        action: 'outlet_price.updated',
        entityType: 'outlet_price',
        entityId: id,
        before: toPriceDto(before),
        after: toPriceDto(after),
      });
      return toPriceDto(after);
    });
  } catch (error) {
    throw mapError(error);
  }
}
