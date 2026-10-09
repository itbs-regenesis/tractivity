import { eq, inArray } from 'drizzle-orm';
import { type ImportIssue, type ImportRow, parseProductCsv } from '@/domain/products-csv';
import type { ImportResultDto } from '@/lib/api-schemas';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db } from '../db/client';
import { newId } from '../db/ids';
import { products } from '../db/schema';

type Existing = typeof products.$inferSelect;

function differs(row: ImportRow, existing: Existing): boolean {
  return (
    existing.name !== row.name ||
    existing.category !== row.category ||
    existing.variantSize !== row.variantSize ||
    existing.barcode !== row.barcode ||
    existing.basePrice !== row.basePrice ||
    existing.isActive !== row.isActive ||
    existing.sortOrder !== row.sortOrder
  );
}

/**
 * Imports products from CSV, matching on sku_code (new SKUs are created, known ones updated).
 * All or nothing: if any row has an issue, including a barcode that already belongs to another
 * SKU, nothing is written. A dry run reports exactly what a real run would do, without writing.
 * The same function seeds the demo data, so the demo and a real import cannot differ.
 */
export async function importProducts(
  db: Db,
  context: RequestContext,
  csv: string,
  dryRun: boolean,
): Promise<ImportResultDto> {
  const { rows, issues } = parseProductCsv(csv);
  const found: ImportIssue[] = [...issues];
  const empty = { dryRun, created: 0, updated: 0, unchanged: 0 };
  if (found.length > 0) return { ...empty, ok: false, issues: found };

  const existing = await db
    .select()
    .from(products)
    .where(
      inArray(
        products.skuCode,
        rows.map((r) => r.skuCode),
      ),
    );
  const bySku = new Map(existing.map((p) => [p.skuCode, p]));

  const barcodes = rows.flatMap((r) => (r.barcode ? [r.barcode] : []));
  if (barcodes.length > 0) {
    const owners = await db
      .select({ skuCode: products.skuCode, barcode: products.barcode })
      .from(products)
      .where(inArray(products.barcode, barcodes));
    const ownerOf = new Map(owners.map((o) => [o.barcode, o.skuCode]));
    for (const row of rows) {
      const owner = row.barcode ? ownerOf.get(row.barcode) : undefined;
      if (owner && owner !== row.skuCode) {
        found.push({
          line: row.line,
          field: 'barcode',
          code: 'barcode_taken',
          value: row.barcode ?? '',
        });
      }
    }
  }
  if (found.length > 0) return { ...empty, ok: false, issues: found };

  const toCreate = rows.filter((r) => !bySku.has(r.skuCode));
  const toUpdate = rows.filter((r) => {
    const current = bySku.get(r.skuCode);
    return current !== undefined && differs(r, current);
  });
  const unchanged = rows.length - toCreate.length - toUpdate.length;
  const summary = { dryRun, created: toCreate.length, updated: toUpdate.length, unchanged };
  if (dryRun) return { ...summary, ok: true, issues: [] };

  await db.transaction(async (tx) => {
    for (const row of toCreate) {
      await tx.insert(products).values({
        id: newId(),
        skuCode: row.skuCode,
        name: row.name,
        category: row.category,
        variantSize: row.variantSize,
        barcode: row.barcode,
        basePrice: row.basePrice,
        isActive: row.isActive,
        sortOrder: row.sortOrder,
      });
    }
    for (const row of toUpdate) {
      await tx
        .update(products)
        .set({
          name: row.name,
          category: row.category,
          variantSize: row.variantSize,
          barcode: row.barcode,
          basePrice: row.basePrice,
          isActive: row.isActive,
          sortOrder: row.sortOrder,
        })
        .where(eq(products.skuCode, row.skuCode));
    }
    await writeAudit(tx, context, {
      action: 'product.imported',
      entityType: 'product',
      after: { created: toCreate.length, updated: toUpdate.length, unchanged, rows: rows.length },
    });
  });
  return { ...summary, ok: true, issues: [] };
}
