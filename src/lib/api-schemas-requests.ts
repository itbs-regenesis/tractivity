/**
 * API contracts for requests, direct stock entry and notifications (Phase 4). Same rules as the
 * other api-schemas files: validation, OpenAPI and the browser types all come from here.
 */
import { z } from 'zod';
import {
  ADJUSTMENT_REASONS,
  REQUEST_STATUSES,
  REQUEST_TYPES,
  RETURN_CONDITIONS,
} from '@/domain/enums';

const iso = () => z.iso.datetime();
const id = () => z.uuid();
const qty = () => z.number().int().positive().max(9_999);
const note = () => z.string().trim().max(300);

// ---- creating
export const createRequestBody = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('restock'),
    items: z
      .array(z.object({ productId: id(), qty: qty() }))
      .min(1)
      .max(100),
    note: note().optional(),
  }),
  z.object({
    type: z.literal('adjustment'),
    items: z
      .array(
        z.object({
          productId: id(),
          countedQty: z.number().int().min(0).max(99_999),
          reason: z.enum(ADJUSTMENT_REASONS),
        }),
      )
      .min(1)
      .max(100),
    note: note().optional(),
  }),
  z.object({
    type: z.literal('void'),
    orderId: id(),
    reason: z.string().trim().min(3).max(300),
  }),
  z.object({
    type: z.literal('return'),
    orderId: id(),
    items: z
      .array(z.object({ orderLineId: id(), qty: qty(), condition: z.enum(RETURN_CONDITIONS) }))
      .min(1)
      .max(100),
    note: note().optional(),
  }),
]);

// ---- reading
export const requestItemDto = z.object({
  id: id(),
  productId: id(),
  skuCode: z.string(),
  name: z.string(),
  requestedQty: z.number().int().nullable(),
  approvedQty: z.number().int().nullable(),
  receivedQty: z.number().int().nullable(),
  countedQty: z.number().int().nullable(),
  reasonCode: z.string().nullable(),
  orderLineId: id().nullable(),
  condition: z.enum(RETURN_CONDITIONS).nullable(),
  refundAmount: z.number().int().nullable(),
  /** Adjustment only, while pending: the balance now, and the change an approval would post. */
  currentOnHand: z.number().int().nullable(),
  delta: z.number().int().nullable(),
  /** Return only: units sold on the line and units already returned. */
  soldQty: z.number().int().nullable(),
  returnedQty: z.number().int().nullable(),
});

export const requestDto = z.object({
  id: id(),
  type: z.enum(REQUEST_TYPES),
  status: z.enum(REQUEST_STATUSES),
  outletId: id(),
  outletName: z.string(),
  requestedBy: id(),
  requestedByName: z.string(),
  note: z.string().nullable(),
  orderId: id().nullable(),
  receiptNo: z.string().nullable(),
  decidedByName: z.string().nullable(),
  decidedAt: iso().nullable(),
  decisionNote: z.string().nullable(),
  receivedAt: iso().nullable(),
  createdAt: iso(),
  items: z.array(requestItemDto),
});

export const requestSummaryDto = requestDto.omit({ items: true }).extend({
  itemCount: z.number().int(),
  units: z.number().int(),
});

export const requestsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  cursor: z.string().max(500).optional(),
  status: z.enum(REQUEST_STATUSES).optional(),
  type: z.enum(REQUEST_TYPES).optional(),
  /** Supervisors only. */
  outletId: id().optional(),
});

// ---- deciding
export const approveBody = z.object({
  /** Restock: approved quantity per item (may be edited down). Return: units accepted. */
  items: z
    .array(z.object({ itemId: id(), approvedQty: z.number().int().min(0).max(9_999) }))
    .max(100)
    .optional(),
  note: note().optional(),
});
export const rejectBody = z.object({ reason: z.string().trim().min(3).max(300) });
export const receiveBody = z.object({
  items: z
    .array(z.object({ itemId: id(), receivedQty: z.number().int().min(0).max(9_999) }))
    .min(1)
    .max(100),
});

// ---- direct entry by a supervisor
export const directEntryBody = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('restock'),
    outletId: id(),
    reason: z.string().trim().min(3).max(300),
    items: z
      .array(z.object({ productId: id(), qty: qty() }))
      .min(1)
      .max(100),
  }),
  z.object({
    kind: z.literal('adjustment'),
    outletId: id(),
    reason: z.enum(ADJUSTMENT_REASONS),
    note: note().optional(),
    items: z
      .array(z.object({ productId: id(), countedQty: z.number().int().min(0).max(99_999) }))
      .min(1)
      .max(100),
  }),
]);
export const directEntryResultDto = z.object({
  outletId: id(),
  movements: z.number().int(),
  units: z.number().int(),
});

// ---- notifications
export const notificationDto = z.object({
  id: id(),
  type: z.string(),
  title: z.string(),
  body: z.string(),
  data: z.record(z.string(), z.unknown()),
  readAt: iso().nullable(),
  createdAt: iso(),
});
export const notificationsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  cursor: z.string().max(500).optional(),
  unread: z.enum(['true', 'false']).optional(),
});
export const markReadBody = z.object({
  ids: z.array(id()).max(200).optional(),
  all: z.boolean().optional(),
});
export const unreadCountDto = z.object({ count: z.number().int() });

export type RequestDto = z.infer<typeof requestDto>;
export type RequestItemDto = z.infer<typeof requestItemDto>;
export type RequestSummaryDto = z.infer<typeof requestSummaryDto>;
export type NotificationDto = z.infer<typeof notificationDto>;
