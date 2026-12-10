import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { SHIFT_STATUSES, STOCK_COUNT_KINDS } from '@/domain/enums';
import { products } from './catalog';
import { createdAt, day, fk, inList, pk, ts } from './columns';
import { users } from './identity';
import { outlets } from './org';

/**
 * One work day of one DA at one outlet. Opening a shift records the opening stock count; closing
 * records the closing count. The two unique constraints are the business rules "one day, one
 * outlet per DA" and "never two DA at one outlet on the same day".
 */
export const shifts = pgTable(
  'shifts',
  {
    id: pk(),
    baId: fk()
      .notNull()
      .references(() => users.id),
    outletId: fk()
      .notNull()
      .references(() => outlets.id),
    businessDate: day().notNull(),
    openedAt: ts().notNull(),
    closedAt: ts(),
    status: text().notNull().default('OPEN'),
    /** The shift the DA chose when starting the day (D128). Null for days before shifts existed. */
    workShift: text(),
    /** Client generated id of the open request, for idempotent retries from the offline queue. */
    clientUuid: uuid(),
    isDummy: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    unique('shifts_ba_date_key').on(t.baId, t.businessDate),
    unique('shifts_outlet_date_key').on(t.outletId, t.businessDate),
    uniqueIndex('shifts_client_uuid_key').on(t.clientUuid).where(sql`${t.clientUuid} is not null`),
    index('shifts_date_idx').on(t.businessDate),
    index('shifts_open_idx').on(t.businessDate).where(sql`${t.status} = 'OPEN'`),
    check('shifts_status_chk', inList(t.status, SHIFT_STATUSES)),
    check(
      'shifts_work_shift_chk',
      sql`${t.workShift} is null or ${t.workShift} in ('PAGI', 'MIDDLE', 'SIANG')`,
    ),
    check('shifts_closed_chk', sql`(${t.status} = 'CLOSED') = (${t.closedAt} is not null)`),
  ],
);

/** Stock counts of a shift, one row per product and kind. Corrections update the row and are audited. */
export const stockCounts = pgTable(
  'stock_counts',
  {
    shiftId: fk()
      .notNull()
      .references(() => shifts.id),
    kind: text().notNull(),
    productId: fk()
      .notNull()
      .references(() => products.id),
    qty: integer().notNull(),
    updatedAt: ts().notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'stock_counts_pk', columns: [t.shiftId, t.kind, t.productId] }),
    check('stock_counts_kind_chk', inList(t.kind, STOCK_COUNT_KINDS)),
    check('stock_counts_qty_chk', sql`${t.qty} >= 0`),
    index('stock_counts_product_idx').on(t.productId),
  ],
);

/**
 * One customer who bought. Immutable except for the void fields (a trigger enforces it). A
 * Manager correction voids the original and links the replacement through corrected_from.
 */
export const sales = pgTable(
  'sales',
  {
    id: pk(),
    clientUuid: uuid().notNull(),
    shiftId: fk()
      .notNull()
      .references(() => shifts.id),
    /** The DA the sale counts for. */
    baId: fk()
      .notNull()
      .references(() => users.id),
    outletId: fk()
      .notNull()
      .references(() => outlets.id),
    /** The business date of the shift the sale belongs to. */
    businessDate: day().notNull(),
    /** Server time at insert: authoritative. */
    serverTime: ts().notNull().defaultNow(),
    /** Device time as sent, kept for the "delayed sync" check. */
    clientTime: ts(),
    /** The event time used for time of day rules: client time when plausible, else server time. */
    occurredAt: ts().notNull(),
    /** Who recorded it: the DA, or a Manager acting on their behalf. */
    createdBy: fk()
      .notNull()
      .references(() => users.id),
    voidedAt: ts(),
    voidReason: text(),
    voidedBy: fk().references(() => users.id),
    correctedFrom: fk(),
    isDummy: boolean().notNull().default(false),
  },
  (t) => [
    unique('sales_client_uuid_key').on(t.clientUuid),
    foreignKey({
      name: 'sales_corrected_from_fk',
      columns: [t.correctedFrom],
      foreignColumns: [t.id],
    }),
    index('sales_date_idx').on(t.businessDate),
    index('sales_ba_date_idx').on(t.baId, t.businessDate),
    index('sales_outlet_date_idx').on(t.outletId, t.businessDate),
    index('sales_shift_idx').on(t.shiftId),
    index('sales_occurred_idx').on(t.occurredAt.desc()),
    check(
      'sales_void_chk',
      sql`(${t.voidedAt} is null and ${t.voidReason} is null and ${t.voidedBy} is null)
        or (${t.voidedAt} is not null and ${t.voidReason} is not null and ${t.voidedBy} is not null)`,
    ),
  ],
);

/** Lines of a sale. APPEND ONLY: never updated or deleted. */
export const saleItems = pgTable(
  'sale_items',
  {
    id: pk(),
    saleId: fk()
      .notNull()
      .references(() => sales.id),
    productId: fk()
      .notNull()
      .references(() => products.id),
    qty: integer().notNull(),
    /**
     * Price per unit of this line, only for sales imported from a file that states its own price
     * (D180). Null for every other sale: the list price of the business date counts (D172).
     */
    unitPriceIdr: integer(),
    /** Not used yet: prepared for per unit serial numbers (spec section 13). */
    serial: text(),
  },
  (t) => [
    index('sale_items_sale_idx').on(t.saleId),
    index('sale_items_product_idx').on(t.productId),
    check('sale_items_qty_chk', sql`${t.qty} between 1 and 1000`),
    check('sale_items_unit_price_chk', sql`${t.unitPriceIdr} >= 0`),
  ],
);

/** Days a DA is not expected to work (holiday, leave). Feeds the proportional target option. */
export const nonWorkingDays = pgTable(
  'non_working_days',
  {
    id: pk(),
    baId: fk()
      .notNull()
      .references(() => users.id),
    businessDate: day().notNull(),
    reason: text().notNull(),
    createdBy: fk()
      .notNull()
      .references(() => users.id),
    isDummy: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    unique('non_working_days_ba_date_key').on(t.baId, t.businessDate),
    index('non_working_days_date_idx').on(t.businessDate),
  ],
);
