import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { ORDER_STATUSES, PROMOTION_SCOPES } from '@/domain/enums';
import { products } from './catalog';
import { createdAt, fk, inList, money, pk, ts } from './columns';
import { users } from './identity';
import { outlets } from './outlets';
import { promotions } from './promotions';

/**
 * A consumer sale. Immutable after creation except completed -> voided; a trigger (migration
 * 0001) rejects every other change and every delete.
 */
export const salesOrders = pgTable(
  'sales_orders',
  {
    id: pk(),
    receiptNo: text().notNull(),
    /** Idempotency key from the device: a retry returns the original sale. */
    clientUuid: uuid().notNull(),
    outletId: fk()
      .notNull()
      .references(() => outlets.id),
    createdBy: fk()
      .notNull()
      .references(() => users.id),
    /** When the BA made the sale (device clock). created_at is the authoritative server time. */
    occurredAt: ts().notNull(),
    /** Asia/Jakarta business day of occurred_at. */
    businessDate: date({ mode: 'string' }).notNull(),
    status: text().notNull().default('completed'),
    grossSubtotal: money().notNull(),
    discountTotal: money().notNull(),
    grandTotal: money().notNull(),
    note: text(),
    isBackdated: boolean().notNull().default(false),
    backdatedReason: text(),
    voidedAt: ts(),
    voidedBy: fk().references(() => users.id),
    voidReason: text(),
    createdAt: createdAt(),
  },
  (t) => [
    unique('sales_orders_receipt_no_key').on(t.receiptNo),
    unique('sales_orders_client_uuid_key').on(t.createdBy, t.clientUuid),
    index('sales_orders_outlet_date_idx').on(t.outletId, t.businessDate),
    index('sales_orders_user_date_idx').on(t.createdBy, t.businessDate),
    index('sales_orders_date_idx').on(t.businessDate),
    check('sales_orders_status_chk', inList(t.status, ORDER_STATUSES)),
    check(
      'sales_orders_amounts_chk',
      sql`${t.grossSubtotal} >= 0 and ${t.discountTotal} >= 0 and ${t.discountTotal} <= ${t.grossSubtotal} and ${t.grandTotal} = ${t.grossSubtotal} - ${t.discountTotal}`,
    ),
    check(
      'sales_orders_void_chk',
      sql`(${t.status} = 'voided') = (${t.voidedAt} is not null and ${t.voidedBy} is not null and ${t.voidReason} is not null)
        and (${t.status} = 'voided' or (${t.voidedAt} is null and ${t.voidedBy} is null and ${t.voidReason} is null))`,
    ),
    check(
      'sales_orders_backdated_chk',
      sql`${t.isBackdated} = false or (${t.backdatedReason} is not null and length(trim(${t.backdatedReason})) > 0)`,
    ),
  ],
);

/** Lines keep snapshots of the SKU, name and price used, so history never changes. */
export const salesOrderLines = pgTable(
  'sales_order_lines',
  {
    id: pk(),
    orderId: fk()
      .notNull()
      .references(() => salesOrders.id),
    productId: fk()
      .notNull()
      .references(() => products.id),
    skuCodeSnapshot: text().notNull(),
    productNameSnapshot: text().notNull(),
    qty: integer().notNull(),
    unitPrice: money().notNull(),
    lineSubtotal: money().notNull(),
    lineDiscount: money().notNull().default(0),
    /** This line's share of basket level discounts (largest remainder allocation). */
    basketDiscountAlloc: money().notNull().default(0),
    lineTotal: money().notNull(),
    appliedPromotions: jsonb().notNull().default(sql`'[]'::jsonb`),
    /** Gift lines are priced 0 and post gift_out movements. */
    isGift: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index('sales_order_lines_order_idx').on(t.orderId),
    index('sales_order_lines_product_idx').on(t.productId),
    check('sales_order_lines_qty_chk', sql`${t.qty} > 0`),
    check(
      'sales_order_lines_amounts_chk',
      sql`${t.unitPrice} >= 0
        and ${t.lineSubtotal} = ${t.unitPrice} * ${t.qty}
        and ${t.lineDiscount} >= 0 and ${t.basketDiscountAlloc} >= 0
        and ${t.lineDiscount} + ${t.basketDiscountAlloc} <= ${t.lineSubtotal}
        and ${t.lineTotal} = ${t.lineSubtotal} - ${t.lineDiscount} - ${t.basketDiscountAlloc}`,
    ),
    check('sales_order_lines_gift_chk', sql`${t.isGift} = false or ${t.unitPrice} = 0`),
    check('sales_order_lines_promotions_chk', sql`jsonb_typeof(${t.appliedPromotions}) = 'array'`),
  ],
);

/** Flat per promotion amounts for analytics without parsing the JSON on every line. */
export const orderPromotions = pgTable(
  'order_promotions',
  {
    orderId: fk()
      .notNull()
      .references(() => salesOrders.id),
    promotionId: fk()
      .notNull()
      .references(() => promotions.id),
    scope: text().notNull(),
    amount: money().notNull(),
    detail: jsonb().notNull().default(sql`'{}'::jsonb`),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: 'order_promotions_pkey', columns: [t.orderId, t.promotionId, t.scope] }),
    index('order_promotions_promotion_idx').on(t.promotionId),
    check('order_promotions_scope_chk', inList(t.scope, PROMOTION_SCOPES)),
    check('order_promotions_amount_chk', sql`${t.amount} >= 0`),
  ],
);
