import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, pgTable, text, unique } from 'drizzle-orm/pg-core';
import { createdAt, fk, money, pk, ts } from './columns';
import { outlets } from './outlets';

export const products = pgTable(
  'products',
  {
    id: pk(),
    skuCode: text().notNull(),
    name: text().notNull(),
    category: text().notNull(),
    variantSize: text(),
    barcode: text(),
    basePrice: money().notNull(),
    imageUrl: text(),
    isActive: boolean().notNull().default(true),
    sortOrder: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    unique('products_sku_code_key').on(t.skuCode),
    // NULL barcodes do not collide; a real barcode identifies exactly one product.
    unique('products_barcode_key').on(t.barcode),
    check('products_base_price_chk', sql`${t.basePrice} >= 0`),
    check(
      'products_barcode_format_chk',
      sql`${t.barcode} is null or ${t.barcode} ~ '^[0-9]{8,14}$'`,
    ),
    index('products_category_idx').on(t.category, t.sortOrder),
  ],
);

/**
 * Per outlet price override with an effective range. A product's price at an outlet is the
 * active override, else products.base_price. Ranges for one outlet and product never overlap:
 * enforced by the exclusion constraint added in migration 0001 (Drizzle cannot express it).
 */
export const outletPrices = pgTable(
  'outlet_prices',
  {
    id: pk(),
    outletId: fk()
      .notNull()
      .references(() => outlets.id),
    productId: fk()
      .notNull()
      .references(() => products.id),
    price: money().notNull(),
    validFrom: ts().notNull(),
    /** NULL means open ended. */
    validTo: ts(),
    createdAt: createdAt(),
  },
  (t) => [
    check('outlet_prices_price_chk', sql`${t.price} >= 0`),
    check('outlet_prices_range_chk', sql`${t.validTo} is null or ${t.validTo} > ${t.validFrom}`),
    index('outlet_prices_lookup_idx').on(t.outletId, t.productId, t.validFrom),
    index('outlet_prices_product_idx').on(t.productId),
  ],
);
