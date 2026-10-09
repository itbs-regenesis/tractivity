import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, text, unique } from 'drizzle-orm/pg-core';
import {
  ADJUSTMENT_REASONS,
  REQUEST_STATUSES,
  REQUEST_TYPES,
  RETURN_CONDITIONS,
} from '@/domain/enums';
import { products } from './catalog';
import { createdAt, fk, inList, money, pk, ts } from './columns';
import { users } from './identity';
import { outlets } from './outlets';
import { salesOrderLines, salesOrders } from './sales';

export const stockRequests = pgTable(
  'stock_requests',
  {
    id: pk(),
    type: text().notNull(),
    outletId: fk()
      .notNull()
      .references(() => outlets.id),
    requestedBy: fk()
      .notNull()
      .references(() => users.id),
    status: text().notNull().default('pending'),
    note: text(),
    decidedBy: fk().references(() => users.id),
    decidedAt: ts(),
    decisionNote: text(),
    receivedAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [
    index('stock_requests_status_idx').on(t.status, t.type, t.createdAt),
    index('stock_requests_requester_idx').on(t.requestedBy, t.createdAt),
    index('stock_requests_outlet_idx').on(t.outletId, t.createdAt),
    check('stock_requests_type_chk', inList(t.type, REQUEST_TYPES)),
    check('stock_requests_status_chk', inList(t.status, REQUEST_STATUSES)),
    // approved, rejected and received always carry who decided and when
    check(
      'stock_requests_decision_chk',
      sql`${t.status} not in ('approved', 'rejected', 'received') or (${t.decidedBy} is not null and ${t.decidedAt} is not null)`,
    ),
    check(
      'stock_requests_received_chk',
      sql`(${t.status} = 'received') = (${t.receivedAt} is not null)`,
    ),
    check(
      'stock_requests_rejection_chk',
      sql`${t.status} <> 'rejected' or (${t.decisionNote} is not null and length(trim(${t.decisionNote})) > 0)`,
    ),
  ],
);

export const stockRequestItems = pgTable(
  'stock_request_items',
  {
    id: pk(),
    requestId: fk()
      .notNull()
      .references(() => stockRequests.id),
    productId: fk()
      .notNull()
      .references(() => products.id),
    requestedQty: integer(),
    approvedQty: integer(),
    receivedQty: integer(),
    /** Adjustment: the physical count. The delta is computed against the balance at approval. */
    countedQty: integer(),
    reasonCode: text(),
    /** Void and return requests point at the original sale. */
    orderId: fk().references(() => salesOrders.id),
    orderLineId: fk().references(() => salesOrderLines.id),
    condition: text(),
    /** Return: refund for the approved units (net price actually paid). Reduces net revenue. */
    refundAmount: money(),
    createdAt: createdAt(),
  },
  (t) => [
    index('stock_request_items_request_idx').on(t.requestId),
    index('stock_request_items_order_line_idx').on(t.orderLineId),
    unique('stock_request_items_unique_key')
      .on(t.requestId, t.productId, t.orderLineId)
      .nullsNotDistinct(),
    check(
      'stock_request_items_qty_chk',
      sql`(${t.requestedQty} is null or ${t.requestedQty} > 0)
        and (${t.approvedQty} is null or ${t.approvedQty} >= 0)
        and (${t.receivedQty} is null or ${t.receivedQty} >= 0)
        and (${t.countedQty} is null or ${t.countedQty} >= 0)`,
    ),
    check(
      'stock_request_items_reason_chk',
      sql`${t.reasonCode} is null or ${t.reasonCode} in (${sql.join(
        ADJUSTMENT_REASONS.map((reason) => sql.raw(`'${reason}'`)),
        sql`, `,
      )})`,
    ),
    check(
      'stock_request_items_condition_chk',
      sql`${t.condition} is null or ${inList(t.condition, RETURN_CONDITIONS)}`,
    ),
    check(
      'stock_request_items_refund_chk',
      sql`${t.refundAmount} is null or ${t.refundAmount} >= 0`,
    ),
  ],
);
