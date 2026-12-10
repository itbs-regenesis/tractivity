import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { PRODUCT_CHANNELS } from '@/domain/enums';
import { createdAt, inList, pk } from './columns';

export const products = pgTable(
  'products',
  {
    id: pk(),
    /** Product range, e.g. "BARIESUN". Used for grouping and as a KPI filter. */
    range: text().notNull(),
    /** OUR name (Regenesis). Shown on every screen, form and export a Regenesis user reads. */
    name: text().notNull(),
    /** The name Guardian uses. The key for the Guardian report import and reconciliation. */
    guardianName: text().notNull(),
    channel: text().notNull(),
    /** Current list price in rupiah. Its history (product_prices) values every sale (D172). */
    rrpIdr: bigint({ mode: 'number' }),
    /** Not used yet: prepared for barcode scanning (spec section 13). */
    barcodeEan: text(),
    /** Not used yet: true once serial numbers are confirmed to be unique per unit. */
    serialUnique: boolean().notNull().default(false),
    isActive: boolean().notNull().default(true),
    sortOrder: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('products_name_key').on(sql`lower(${t.name})`),
    uniqueIndex('products_guardian_name_key').on(sql`lower(${t.guardianName})`),
    uniqueIndex('products_barcode_key').on(t.barcodeEan).where(sql`${t.barcodeEan} is not null`),
    index('products_range_idx').on(t.range),
    check('products_channel_chk', inList(t.channel, PRODUCT_CHANNELS)),
    check('products_rrp_chk', sql`${t.rrpIdr} is null or ${t.rrpIdr} >= 0`),
  ],
);
