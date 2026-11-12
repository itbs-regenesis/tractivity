import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { products } from './catalog';
import { createdAt, day, fk, pk, ts } from './columns';
import { users } from './identity';
import { outlets } from './org';
import { sales, shifts } from './work';

/*
 * Field data: what the BA and the SPV record on the shop floor besides sales (D99 to D102).
 *
 * Every table here keeps two clocks, so a record can always be traced (D103):
 *   captured_at  when the thing was seen or counted, as reported by the device and bounded by the
 *                server (never later than recorded_at, never older than a day before it);
 *   recorded_at  when the server stored it. This is the authoritative time.
 * plus recorded_by (who), the client_uuid that makes a retry idempotent, and `late` (the device
 * was offline and the record arrived after the late sync limit).
 * All of them are append only: the application role has INSERT and SELECT only (migration 0004).
 */

/**
 * The customer of a sale, when the BA asked for the name and phone number. One row per new sale:
 * either the customer gave both (declined = false) or did not want to be recorded (declined =
 * true, no name or number). Sales from before this existed have no row. Personal data: only the
 * Manager reads the phone number, and every export of it is audited.
 */
export const saleCustomers = pgTable(
  'sale_customers',
  {
    saleId: fk()
      .primaryKey()
      .references(() => sales.id),
    declined: boolean().notNull().default(false),
    name: text(),
    /** Digits with the country code and a plus sign, for example +6281234567890. */
    phone: text(),
    recordedAt: ts().notNull().defaultNow(),
  },
  (t) => [
    check(
      'sale_customers_shape_chk',
      sql`(${t.declined} and ${t.name} is null and ${t.phone} is null)
        or (not ${t.declined} and ${t.name} is not null and ${t.phone} is not null)`,
    ),
    check(
      'sale_customers_name_chk',
      sql`${t.name} is null or char_length(${t.name}) between 2 and 80`,
    ),
    check('sale_customers_phone_chk', sql`${t.phone} is null or ${t.phone} ~ '^\\+[0-9]{8,15}$'`),
    index('sale_customers_phone_idx').on(t.phone).where(sql`${t.phone} is not null`),
  ],
);

/**
 * Data Traffic of one work day: how many people came to the shop, how many the BA approached, how
 * many only looked around at the Uriage counter, and how many Uriage purchases the shop itself
 * counted. A BA keeps the numbers up to date during the day; every save is a NEW revision, the
 * latest revision is the current figure and the earlier ones stay as history.
 * The number of Uriage transactions in the BA's own sales log is computed when it is read, never
 * stored, so it cannot drift from the sales.
 */
export const trafficReports = pgTable(
  'traffic_reports',
  {
    id: pk(),
    clientUuid: uuid().notNull(),
    shiftId: fk()
      .notNull()
      .references(() => shifts.id),
    revision: integer().notNull(),
    baId: fk()
      .notNull()
      .references(() => users.id),
    outletId: fk()
      .notNull()
      .references(() => outlets.id),
    businessDate: day().notNull(),
    /** People who walked into the shop today. */
    visitors: integer().notNull(),
    /** People the BA spoke to or invited to the Uriage counter. */
    approached: integer().notNull(),
    /** People who stopped to look at the Uriage counter without buying. */
    browsing: integer().notNull(),
    /** Uriage purchases the shop counted itself (the cashier's figure); null = not known. */
    storeUriageTransactions: integer(),
    note: text(),
    /** How long a product has been out of stock at the shop, in the BA's own words (D129). */
    stockOutNote: text(),
    /** What competitors are doing at the shop: promo, gift with purchase and so on (D129). */
    competitorActivity: text(),
    /** Tapped tags "BRAND:TYPE" of what competitors do (D138). */
    competitorTags: jsonb().$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    capturedAt: ts().notNull(),
    recordedAt: ts().notNull().defaultNow(),
    recordedBy: fk()
      .notNull()
      .references(() => users.id),
    late: boolean().notNull().default(false),
    isDummy: boolean().notNull().default(false),
  },
  (t) => [
    unique('traffic_reports_client_uuid_key').on(t.clientUuid),
    unique('traffic_reports_shift_revision_key').on(t.shiftId, t.revision),
    index('traffic_reports_date_idx').on(t.businessDate),
    index('traffic_reports_outlet_date_idx').on(t.outletId, t.businessDate),
    index('traffic_reports_ba_date_idx').on(t.baId, t.businessDate),
    check('traffic_reports_revision_chk', sql`${t.revision} >= 1`),
    check(
      'traffic_reports_counts_chk',
      sql`${t.visitors} between 0 and 100000 and ${t.approached} between 0 and 100000
        and ${t.browsing} between 0 and 100000
        and (${t.storeUriageTransactions} is null or ${t.storeUriageTransactions} between 0 and 100000)`,
    ),
    check('traffic_reports_note_chk', sql`${t.note} is null or char_length(${t.note}) <= 300`),
    check(
      'traffic_reports_text_chk',
      sql`(${t.stockOutNote} is null or char_length(${t.stockOutNote}) <= 500)
        and (${t.competitorActivity} is null or char_length(${t.competitorActivity}) <= 1000)`,
    ),
  ],
);

/**
 * One visit of a supervisor to a shop, with the stock counted on the shelf, per product. It tells
 * the Manager which shops are running low so Guardian can be asked to restock. It is a reading of
 * the shelf, not stock management: nothing is added or subtracted anywhere.
 */
export const stockVisits = pgTable(
  'stock_visits',
  {
    id: pk(),
    clientUuid: uuid().notNull(),
    outletId: fk()
      .notNull()
      .references(() => outlets.id),
    businessDate: day().notNull(),
    /** The supervisor (or Manager) who counted. */
    visitedBy: fk()
      .notNull()
      .references(() => users.id),
    /** The supervisor says: this shop needs restocking, go back to Guardian. */
    restockAdvised: boolean().notNull().default(false),
    note: text(),
    /** Products counted and how many of them are at or below the low stock level of that moment. */
    itemCount: integer().notNull(),
    lowCount: integer().notNull(),
    /** The low stock level (units) that was in force when the visit was recorded. */
    lowLevel: integer().notNull(),
    capturedAt: ts().notNull(),
    recordedAt: ts().notNull().defaultNow(),
    late: boolean().notNull().default(false),
    isDummy: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    unique('stock_visits_client_uuid_key').on(t.clientUuid),
    index('stock_visits_outlet_idx').on(t.outletId, t.recordedAt.desc()),
    index('stock_visits_date_idx').on(t.businessDate),
    check(
      'stock_visits_counts_chk',
      sql`${t.itemCount} >= 1 and ${t.lowCount} between 0 and ${t.itemCount}`,
    ),
    check('stock_visits_note_chk', sql`${t.note} is null or char_length(${t.note}) <= 300`),
  ],
);

export const stockVisitItems = pgTable(
  'stock_visit_items',
  {
    visitId: fk()
      .notNull()
      .references(() => stockVisits.id),
    productId: fk()
      .notNull()
      .references(() => products.id),
    qty: integer().notNull(),
  },
  (t) => [
    primaryKey({ name: 'stock_visit_items_pk', columns: [t.visitId, t.productId] }),
    index('stock_visit_items_product_idx').on(t.productId),
    check('stock_visit_items_qty_chk', sql`${t.qty} between 0 and 100000`),
  ],
);
