import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  numeric,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { products } from './catalog';
import { createdAt, day, fk, pk, ts } from './columns';
import { users } from './identity';
import { outlets } from './org';

/**
 * Every list price a product has had (D172). A sale is valued at the price in force on its business
 * date, so a price change never rewrites what was sold before it. Rows are written by a database
 * trigger on `products` (migration 0012), whatever path changed the price.
 */
export const productPrices = pgTable(
  'product_prices',
  {
    productId: fk()
      .notNull()
      .references(() => products.id),
    priceIdr: bigint({ mode: 'number' }).notNull(),
    validFrom: day().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.validFrom], name: 'product_prices_pkey' }),
    check('product_prices_price_chk', sql`${t.priceIdr} >= 0`),
  ],
);

/** A Guardian event or promotion in the calendar (D173). Analysis only: it changes no figure. */
export const promoEvents = pgTable(
  'promo_events',
  {
    id: pk(),
    name: text().notNull(),
    startDate: day().notNull(),
    endDate: day().notNull(),
    note: text(),
    promoTypes: text().array().notNull(),
    otherPromo: text(),
    createdBy: fk()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    updatedAt: ts(),
    /** A removed event is only hidden; the audit log keeps who removed it. */
    deletedAt: ts(),
    deletedBy: fk().references(() => users.id),
    isDummy: boolean().notNull().default(false),
  },
  (t) => [
    index('promo_events_dates_idx').on(t.startDate, t.endDate),
    check('promo_events_dates_chk', sql`${t.endDate} >= ${t.startDate}`),
    check(
      'promo_events_types_chk',
      sql`cardinality(${t.promoTypes}) >= 1 and ${t.promoTypes} <@ array['DISKON','BUNDLING','REFERRAL','WORKSHOP','GWP','LAINNYA']::text[]`,
    ),
  ],
);

export const promoEventOutlets = pgTable(
  'promo_event_outlets',
  {
    eventId: fk()
      .notNull()
      .references(() => promoEvents.id),
    outletId: fk()
      .notNull()
      .references(() => outlets.id),
  },
  (t) => [
    uniqueIndex('promo_event_outlets_pair_key').on(t.eventId, t.outletId),
    index('promo_event_outlets_outlet_idx').on(t.outletId),
  ],
);

export const promoEventDiscounts = pgTable(
  'promo_event_discounts',
  {
    eventId: fk()
      .notNull()
      .references(() => promoEvents.id),
    productId: fk()
      .notNull()
      .references(() => products.id),
    percent: numeric({ precision: 5, scale: 2, mode: 'number' }).notNull(),
  },
  (t) => [
    uniqueIndex('promo_event_discounts_pair_key').on(t.eventId, t.productId),
    check('promo_event_discounts_percent_chk', sql`${t.percent} >= 0 and ${t.percent} <= 100`),
  ],
);
