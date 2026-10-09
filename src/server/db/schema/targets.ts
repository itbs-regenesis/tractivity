import { sql } from 'drizzle-orm';
import { char, check, integer, pgTable, primaryKey, unique } from 'drizzle-orm/pg-core';
import { products } from './catalog';
import { createdAt, fk, money, pk } from './columns';
import { users } from './identity';

/** Monthly target per BA. Targets belong to the BA; stock belongs to the outlet. */
export const salesTargets = pgTable(
  'sales_targets',
  {
    id: pk(),
    userId: fk()
      .notNull()
      .references(() => users.id),
    /** Asia/Jakarta calendar month, 'YYYY-MM'. */
    yearMonth: char({ length: 7 }).notNull(),
    revenueTarget: money().notNull(),
    qtyTarget: integer().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique('sales_targets_user_month_key').on(t.userId, t.yearMonth),
    check('sales_targets_month_chk', sql`${t.yearMonth} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
    check('sales_targets_amounts_chk', sql`${t.revenueTarget} >= 0 and ${t.qtyTarget} >= 0`),
  ],
);

export const salesTargetItems = pgTable(
  'sales_target_items',
  {
    targetId: fk()
      .notNull()
      .references(() => salesTargets.id, { onDelete: 'cascade' }),
    productId: fk()
      .notNull()
      .references(() => products.id),
    qtyTarget: integer().notNull(),
    revenueTarget: money(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: 'sales_target_items_pkey', columns: [t.targetId, t.productId] }),
    check(
      'sales_target_items_amounts_chk',
      sql`${t.qtyTarget} >= 0 and (${t.revenueTarget} is null or ${t.revenueTarget} >= 0)`,
    ),
  ],
);
