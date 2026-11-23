import { and, asc, eq, gt, ilike, or, type SQL, sql } from 'drizzle-orm';
import type { ProductChannel } from '@/domain/enums';
import { AppError } from '@/domain/errors';
import { type ImportIssue, parseProductCsv } from '@/domain/imports';
import type { CatalogueItemDto, ImportResultDto, ProductDto } from '@/lib/api-schemas';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db, Tx } from '../db/client';
import { PG_UNIQUE_VIOLATION, pgCode, pgConstraint } from '../db/errors';
import { newId } from '../db/ids';
import { products } from '../db/schema';
import { decodeCursor, encodeCursor } from '../http/cursor';
import { rollbackWith, transactional } from './dry-run';
import { likePattern } from './search';

type Row = typeof products.$inferSelect;

export const toProductDto = (row: Row): ProductDto => ({
  id: row.id,
  range: row.range,
  name: row.name,
  guardianName: row.guardianName,
  channel: row.channel as ProductChannel,
  rrpIdr: row.rrpIdr,
  barcodeEan: row.barcodeEan,
  serialUnique: row.serialUnique,
  isActive: row.isActive,
  sortOrder: row.sortOrder,
});

/** The product as a DA sees it: our name only, no Guardian name (D149). */
export const toCatalogueItem = ({
  guardianName: _guardianName,
  ...item
}: ProductDto): CatalogueItemDto => item;

/** The catalogue in display order: by range, then the order the products were loaded in. */
const displayOrder = [asc(products.range), asc(products.sortOrder), asc(products.name)];

export async function listProducts(
  db: Db | Tx,
  options: {
    q?: string | undefined;
    range?: string | undefined;
    includeInactive: boolean;
    limit: number;
    cursor?: string | undefined;
  },
): Promise<{ items: ProductDto[]; nextCursor: string | null }> {
  const conditions: SQL[] = [];
  if (!options.includeInactive) conditions.push(eq(products.isActive, true));
  if (options.range) conditions.push(eq(products.range, options.range));
  if (options.q) {
    const pattern = likePattern(options.q);
    // either name finds the product (D149)
    const match = or(
      ilike(products.name, pattern),
      ilike(products.guardianName, pattern),
      ilike(products.range, pattern),
    );
    if (match) conditions.push(match);
  }
  if (options.cursor) {
    const [range, order, id] = decodeCursor(options.cursor, 3) as [string, number, string];
    const after = or(
      gt(products.range, range),
      and(eq(products.range, range), gt(products.sortOrder, order)),
      and(eq(products.range, range), eq(products.sortOrder, order), gt(products.id, id)),
    );
    if (after) conditions.push(after);
  }
  const rows = await db
    .select()
    .from(products)
    .where(and(...conditions))
    .orderBy(...displayOrder, asc(products.id))
    .limit(options.limit + 1);
  const hasMore = rows.length > options.limit;
  const pageRows = hasMore ? rows.slice(0, options.limit) : rows;
  const last = pageRows[pageRows.length - 1];
  return {
    items: pageRows.map(toProductDto),
    nextCursor: hasMore && last ? encodeCursor([last.range, last.sortOrder, last.id]) : null,
  };
}

/** Every active product in display order. Used by the stock count and the sale picker. */
export async function activeCatalogue(db: Db | Tx): Promise<CatalogueItemDto[]> {
  const rows = await db
    .select()
    .from(products)
    .where(eq(products.isActive, true))
    .orderBy(...displayOrder, asc(products.id));
  return rows.map((row) => toCatalogueItem(toProductDto(row)));
}

export async function listRanges(db: Db): Promise<string[]> {
  const rows = await db
    .selectDistinct({ range: products.range })
    .from(products)
    .orderBy(asc(products.range));
  return rows.map((r) => r.range);
}

function conflictFrom(error: unknown): never {
  if (pgCode(error) === PG_UNIQUE_VIOLATION) {
    const constraint = pgConstraint(error) ?? '';
    throw new AppError('CONFLICT', {
      field: constraint.includes('barcode')
        ? 'barcodeEan'
        : constraint.includes('guardian')
          ? 'guardianName'
          : 'name',
    });
  }
  throw error;
}

export async function createProduct(
  db: Db,
  context: RequestContext,
  input: {
    range: string;
    name: string;
    guardianName?: string | undefined;
    channel: ProductChannel;
    rrpIdr?: number | null | undefined;
    barcodeEan?: string | null | undefined;
  },
): Promise<ProductDto> {
  try {
    return await db.transaction(async (tx) => {
      const [{ next } = { next: 0 }] = await tx
        .select({ next: sql<number>`coalesce(max(${products.sortOrder}), 0) + 10` })
        .from(products)
        .where(eq(products.range, input.range));
      const [row] = await tx
        .insert(products)
        .values({
          id: newId(),
          range: input.range,
          name: input.name,
          guardianName: input.guardianName ?? input.name,
          channel: input.channel,
          rrpIdr: input.rrpIdr ?? null,
          barcodeEan: input.barcodeEan ?? null,
          sortOrder: Number(next),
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
    return conflictFrom(error);
  }
}

export async function updateProduct(
  db: Db,
  context: RequestContext,
  id: string,
  patch: {
    range?: string | undefined;
    name?: string | undefined;
    guardianName?: string | undefined;
    /** Required when the Guardian name changes: it is the key of the reconciliation. */
    reason?: string | undefined;
    channel?: ProductChannel | undefined;
    rrpIdr?: number | null | undefined;
    barcodeEan?: string | null | undefined;
    isActive?: boolean | undefined;
    sortOrder?: number | undefined;
  },
): Promise<ProductDto> {
  try {
    return await db.transaction(async (tx) => {
      const [before] = await tx.select().from(products).where(eq(products.id, id)).for('update');
      if (!before) throw new AppError('NOT_FOUND');
      const { reason, ...fields } = patch;
      const defined = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
      const guardianChanged =
        patch.guardianName !== undefined && patch.guardianName !== before.guardianName;
      if (guardianChanged && !reason) {
        throw new AppError('VALIDATION_FAILED', {
          fields: [{ path: 'reason', message: 'required' }],
        });
      }
      const [after] =
        Object.keys(defined).length > 0
          ? await tx.update(products).set(defined).where(eq(products.id, id)).returning()
          : [before];
      if (!after) throw new AppError('NOT_FOUND');
      await writeAudit(tx, context, {
        action: 'product.updated',
        entityType: 'product',
        entityId: id,
        before: toProductDto(before),
        after: toProductDto(after),
        reason: guardianChanged ? (reason ?? null) : null,
      });
      return toProductDto(after);
    });
  } catch (error) {
    return conflictFrom(error);
  }
}

/**
 * Creates or updates products from CSV text, matched by the GUARDIAN name (the stable key, D149).
 * Existing products keep their id (so history stays attached) and take the new range, channel,
 * price, barcode and active flag. Our own name changes only when the file carries one; a new
 * product without one takes the Guardian name until the Regenesis name is known.
 */
export async function importProducts(
  db: Db,
  context: RequestContext | null,
  csv: string,
  dryRun: boolean,
): Promise<ImportResultDto> {
  const parsed = parseProductCsv(csv);
  if (parsed.issues.length > 0)
    return { created: 0, updated: 0, issues: parsed.issues, credentials: [] };

  return transactional(db, dryRun, async (tx) => {
    const issues: ImportIssue[] = [];
    let created = 0;
    let updated = 0;
    let order = 0;
    for (const row of parsed.rows) {
      order += 10;
      const [exists] = await tx
        .select({ id: products.id })
        .from(products)
        .where(sql`lower(${products.guardianName}) = ${row.guardianName.toLowerCase()}`);
      // A blank cell never erases what is already stored: only filled cells change an existing product.
      const changes = {
        range: row.range,
        channel: row.channel,
        ...(row.name !== null && { name: row.name }),
        ...(row.rrpIdr !== null && { rrpIdr: row.rrpIdr }),
        ...(row.barcodeEan !== null && { barcodeEan: row.barcodeEan }),
        ...(row.serialUnique !== null && { serialUnique: row.serialUnique }),
        ...(row.isActive !== null && { isActive: row.isActive }),
        ...(row.sortOrder !== null && { sortOrder: row.sortOrder }),
      };
      const fresh = {
        ...changes,
        rrpIdr: row.rrpIdr,
        barcodeEan: row.barcodeEan,
        serialUnique: row.serialUnique ?? false,
        isActive: row.isActive ?? true,
        sortOrder: row.sortOrder ?? order,
      };
      try {
        // a savepoint, so one duplicate barcode does not poison the rest of the import
        await tx.transaction(async (inner) => {
          if (exists) await inner.update(products).set(changes).where(eq(products.id, exists.id));
          else {
            await inner.insert(products).values({
              id: newId(),
              ...fresh,
              name: row.name ?? row.guardianName,
              guardianName: row.guardianName,
            });
          }
        });
        if (exists) updated++;
        else created++;
      } catch (error) {
        if (pgCode(error) !== PG_UNIQUE_VIOLATION) throw error;
        issues.push({ line: row.line, field: 'barcode_ean', code: 'duplicate_barcode' });
      }
    }
    if (issues.length > 0) return rollbackWith({ created: 0, updated: 0, issues, credentials: [] });
    if (context && !dryRun) {
      await writeAudit(tx, context, {
        action: 'product.imported',
        entityType: 'product',
        after: { rows: parsed.rows.length, created, updated },
      });
    }
    return { created, updated, issues: [], credentials: [] };
  });
}
