import { and, asc, eq, gt, ilike, or, type SQL } from 'drizzle-orm';
import { AppError } from '@/domain/errors';
import type { ProductDto } from '@/lib/api-schemas';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db } from '../db/client';
import { PG_UNIQUE_VIOLATION, pgCode, pgConstraint } from '../db/errors';
import { newId } from '../db/ids';
import { products } from '../db/schema';
import { decodeCursor, encodeCursor } from '../http/cursor';
import { likePattern } from './search';

type ProductRow = typeof products.$inferSelect;

export function toProductDto(row: ProductRow): ProductDto {
  return {
    id: row.id,
    skuCode: row.skuCode,
    name: row.name,
    category: row.category,
    variantSize: row.variantSize,
    barcode: row.barcode,
    basePrice: row.basePrice,
    imageUrl: row.imageUrl,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
  };
}

export async function listProducts(
  db: Db,
  options: {
    /** BA only ever see products that can be sold. */
    onlyActive: boolean;
    active?: boolean | undefined;
    q?: string | undefined;
    limit: number;
    cursor?: string | undefined;
  },
): Promise<{ items: ProductDto[]; nextCursor: string | null }> {
  const conditions: SQL[] = [];
  if (options.onlyActive) conditions.push(eq(products.isActive, true));
  else if (options.active !== undefined) conditions.push(eq(products.isActive, options.active));
  if (options.q) {
    const pattern = likePattern(options.q);
    const match = or(
      ilike(products.skuCode, pattern),
      ilike(products.name, pattern),
      ilike(products.barcode, pattern),
    );
    if (match) conditions.push(match);
  }
  if (options.cursor) {
    const [sortOrder, id] = decodeCursor(options.cursor, 2) as [number, string];
    const after = or(
      gt(products.sortOrder, sortOrder),
      and(eq(products.sortOrder, sortOrder), gt(products.id, id)),
    );
    if (after) conditions.push(after);
  }

  const rows = await db
    .select()
    .from(products)
    .where(and(...conditions))
    .orderBy(asc(products.sortOrder), asc(products.id))
    .limit(options.limit + 1);
  const hasMore = rows.length > options.limit;
  const pageRows = hasMore ? rows.slice(0, options.limit) : rows;
  const last = pageRows[pageRows.length - 1];
  return {
    items: pageRows.map(toProductDto),
    nextCursor: hasMore && last ? encodeCursor([last.sortOrder, last.id]) : null,
  };
}

function conflictFor(error: unknown): AppError | null {
  if (pgCode(error) !== PG_UNIQUE_VIOLATION) return null;
  const constraint = pgConstraint(error) ?? '';
  return new AppError('CONFLICT', {
    field: constraint.includes('barcode') ? 'barcode' : 'skuCode',
  });
}

export async function createProduct(
  db: Db,
  context: RequestContext,
  input: {
    skuCode: string;
    name: string;
    category: string;
    basePrice: number;
    variantSize?: string | null | undefined;
    barcode?: string | null | undefined;
    imageUrl?: string | null | undefined;
    isActive?: boolean | undefined;
    sortOrder?: number | undefined;
  },
): Promise<ProductDto> {
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(products)
        .values({
          id: newId(),
          skuCode: input.skuCode,
          name: input.name,
          category: input.category,
          basePrice: input.basePrice,
          variantSize: input.variantSize ?? null,
          barcode: input.barcode ?? null,
          imageUrl: input.imageUrl ?? null,
          isActive: input.isActive ?? true,
          sortOrder: input.sortOrder ?? 0,
        })
        .returning();
      if (!row) throw new Error('insert returned no row');
      await writeAudit(tx, context, {
        action: 'product.created',
        entityType: 'product',
        entityId: row.id,
        after: toProductDto(row),
      });
      return toProductDto(row);
    });
  } catch (error) {
    throw conflictFor(error) ?? error;
  }
}

export async function updateProduct(
  db: Db,
  context: RequestContext,
  id: string,
  patch: Partial<Omit<ProductDto, 'id' | 'skuCode'>>,
): Promise<ProductDto> {
  try {
    return await db.transaction(async (tx) => {
      const [before] = await tx.select().from(products).where(eq(products.id, id)).for('update');
      if (!before) throw new AppError('NOT_FOUND');
      const [after] = await tx.update(products).set(patch).where(eq(products.id, id)).returning();
      if (!after) throw new AppError('NOT_FOUND');
      await writeAudit(tx, context, {
        action: 'product.updated',
        entityType: 'product',
        entityId: id,
        before: toProductDto(before),
        after: toProductDto(after),
      });
      return toProductDto(after);
    });
  } catch (error) {
    throw conflictFor(error) ?? error;
  }
}
