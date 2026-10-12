import { and, asc, eq } from 'drizzle-orm';
import { AppError } from '@/domain/errors';
import type { CatalogDto } from '@/lib/api-schemas-sales';
import type { Db } from '../db/client';
import { outlets, products, stockBalances } from '../db/schema';
import { giftProductIdsOf, giftProductInfo, loadPromotions, toPromotionDto } from './promotions';
import { resolveUnitPrices } from './sales';
import { getIntSetting } from './settings';

/**
 * Everything the sell screen needs for an outlet in one call: active products with their price
 * here and stock, plus the promotions that could run, so the browser can preview the cart with
 * the same engine the server uses. The server still re-prices on save.
 */
export async function buildCatalog(db: Db, outletId: string, now: Date): Promise<CatalogDto> {
  const [outlet] = await db.select().from(outlets).where(eq(outlets.id, outletId));
  if (!outlet) throw new AppError('NOT_FOUND');

  const rows = await db
    .select({ product: products, onHand: stockBalances.qtyOnHand })
    .from(products)
    .leftJoin(
      stockBalances,
      and(eq(stockBalances.productId, products.id), eq(stockBalances.outletId, outletId)),
    )
    .where(eq(products.isActive, true))
    .orderBy(asc(products.sortOrder), asc(products.skuCode));
  const prices = await resolveUnitPrices(
    db,
    outletId,
    rows.map((r) => ({ id: r.product.id, basePrice: r.product.basePrice })),
    now,
  );
  const promos = await loadPromotions(db, outletId, now);
  const giftProducts = await giftProductInfo(db, giftProductIdsOf(promos));

  return {
    outletId,
    outletName: outlet.name,
    initialized: outlet.stockInitializedAt !== null,
    lowStockThreshold: await getIntSetting(db, 'low_stock_threshold', 2),
    items: rows.map(({ product, onHand }) => ({
      productId: product.id,
      skuCode: product.skuCode,
      name: product.name,
      category: product.category,
      variantSize: product.variantSize,
      barcode: product.barcode,
      unitPrice: prices.get(product.id) ?? product.basePrice,
      onHand: onHand ?? 0,
    })),
    promotions: promos.map(toPromotionDto),
    giftProducts,
  };
}
