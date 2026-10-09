import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { createdAt, fk, pk, ts } from './columns';
import { users } from './identity';

export const outlets = pgTable(
  'outlets',
  {
    id: pk(),
    /** Short code used in receipt numbers, e.g. GRD-PIK. */
    code: text().notNull(),
    name: text().notNull(),
    city: text().notNull(),
    address: text(),
    isActive: boolean().notNull().default(true),
    /** Set once, when the opening stock wizard is confirmed. NULL means not initialized yet. */
    stockInitializedAt: ts(),
    initializedBy: fk().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    unique('outlets_code_key').on(t.code),
    check('outlets_code_format_chk', sql`${t.code} ~ '^[A-Z0-9][A-Z0-9-]{1,19}$'`),
    check(
      'outlets_initialization_pair_chk',
      sql`(${t.stockInitializedAt} is null) = (${t.initializedBy} is null)`,
    ),
  ],
);

/** Where a BA works now. A session from a previous business day counts as ended (4.9). */
export const outletSessions = pgTable(
  'outlet_sessions',
  {
    id: pk(),
    userId: fk()
      .notNull()
      .references(() => users.id),
    outletId: fk()
      .notNull()
      .references(() => outlets.id),
    startedAt: ts().notNull().defaultNow(),
    endedAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [
    index('outlet_sessions_user_started_idx').on(t.userId, t.startedAt.desc()),
    index('outlet_sessions_outlet_idx').on(t.outletId),
    // At most one open session per user: choosing an outlet ends the previous one.
    uniqueIndex('outlet_sessions_one_open_per_user_idx')
      .on(t.userId)
      .where(sql`${t.endedAt} is null`),
    check('outlet_sessions_order_chk', sql`${t.endedAt} is null or ${t.endedAt} >= ${t.startedAt}`),
  ],
);

/** Per outlet per business day receipt sequence, bumped in the same transaction as the sale. */
export const receiptCounters = pgTable(
  'receipt_counters',
  {
    outletId: fk()
      .notNull()
      .references(() => outlets.id),
    businessDate: date({ mode: 'string' }).notNull(),
    lastSeq: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: 'receipt_counters_pkey', columns: [t.outletId, t.businessDate] }),
    check('receipt_counters_seq_chk', sql`${t.lastSeq} >= 0`),
  ],
);
