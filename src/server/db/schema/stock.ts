import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, primaryKey, text, uuid } from 'drizzle-orm/pg-core';
import { MOVEMENT_REF_TYPES, MOVEMENT_TYPES } from '@/domain/ledger';
import { products } from './catalog';
import { createdAt, fk, inList, pk, ts } from './columns';
import { users } from './identity';
import { outlets } from './outlets';

/**
 * The stock ledger. APPEND ONLY: rows are never updated or deleted. The application role has
 * no UPDATE/DELETE/TRUNCATE privilege and triggers raise on any attempt (migrations 0001, 0002).
 * Corrections are new rows.
 */
export const stockMovements = pgTable(
  'stock_movements',
  {
    id: pk(),
    outletId: fk()
      .notNull()
      .references(() => outlets.id),
    productId: fk()
      .notNull()
      .references(() => products.id),
    type: text().notNull(),
    /** Signed. Positive adds stock, negative removes it. Never zero. */
    qtyDelta: integer().notNull(),
    refType: text().notNull(),
    refId: uuid(),
    reason: text(),
    createdBy: fk()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index('stock_movements_position_idx').on(t.outletId, t.productId, t.createdAt),
    index('stock_movements_ref_idx').on(t.refType, t.refId),
    index('stock_movements_created_idx').on(t.createdAt),
    check('stock_movements_type_chk', inList(t.type, MOVEMENT_TYPES)),
    check('stock_movements_ref_type_chk', inList(t.refType, MOVEMENT_REF_TYPES)),
    check('stock_movements_nonzero_chk', sql`${t.qtyDelta} <> 0`),
    // The sign must make sense for the type (mirrors src/domain/ledger.ts MOVEMENT_DIRECTION).
    check(
      'stock_movements_direction_chk',
      sql`(${t.type} in ('opening', 'void_sale', 'return_in', 'restock_in') and ${t.qtyDelta} > 0)
        or (${t.type} in ('sale', 'gift_out') and ${t.qtyDelta} < 0)
        or ${t.type} = 'adjustment'`,
    ),
    check(
      'stock_movements_adjustment_reason_chk',
      sql`${t.type} <> 'adjustment' or (${t.reason} is not null and length(trim(${t.reason})) > 0)`,
    ),
  ],
);

/**
 * Current stock per outlet and product: a projection of stock_movements, updated in the SAME
 * transaction as the movement under SELECT ... FOR UPDATE. Invariant:
 * qty_on_hand = SUM(qty_delta). `pnpm db:reconcile` verifies it.
 */
export const stockBalances = pgTable(
  'stock_balances',
  {
    outletId: fk()
      .notNull()
      .references(() => outlets.id),
    productId: fk()
      .notNull()
      .references(() => products.id),
    qtyOnHand: integer().notNull().default(0),
    updatedAt: ts().notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: 'stock_balances_pkey', columns: [t.outletId, t.productId] }),
    // Safety net: the service refuses first with a friendly error, the database never allows it.
    check('stock_balances_nonnegative_chk', sql`${t.qtyOnHand} >= 0`),
    index('stock_balances_product_idx').on(t.productId),
  ],
);

/**
 * The counted quantity per SKU when an outlet is initialized, including explicit zeros (which
 * post no movement). The primary key makes opening a SKU at an outlet a one time action.
 */
export const stockOpeningCounts = pgTable(
  'stock_opening_counts',
  {
    outletId: fk()
      .notNull()
      .references(() => outlets.id),
    productId: fk()
      .notNull()
      .references(() => products.id),
    countedQty: integer().notNull(),
    countedBy: fk()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: 'stock_opening_counts_pkey', columns: [t.outletId, t.productId] }),
    check('stock_opening_counts_qty_chk', sql`${t.countedQty} >= 0`),
  ],
);
