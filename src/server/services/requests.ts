import { and, desc, eq, inArray, lt, or, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import { AppError } from '@/domain/errors';
import type { MovementInput } from '@/domain/ledger';
import { positionKey } from '@/domain/ledger';
import { refundFor } from '@/domain/returns';
import type {
  approveBody,
  createRequestBody,
  RequestDto,
  RequestItemDto,
  RequestSummaryDto,
  receiveBody,
} from '@/lib/api-schemas-requests';
import { id as t } from '@/lib/i18n/id';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { SessionUser } from '../auth/sessions';
import type { Db, Tx } from '../db/client';
import { newId } from '../db/ids';
import {
  outlets,
  products,
  salesOrderLines,
  salesOrders,
  stockBalances,
  stockRequestItems,
  stockRequests,
  users,
} from '../db/schema';
import { decodeCursor, encodeCursor } from '../http/cursor';
import { lockBalances, recordMovements } from '../ledger/ledger-service';
import { notify, supervisorIds } from './notifications';
import { getActiveOutlet } from './outlet-session';
import { voidSaleTx } from './sales';

type RequestRow = typeof stockRequests.$inferSelect;
type CreateBody = z.infer<typeof createRequestBody>;
type ApproveBody = z.infer<typeof approveBody>;
type ReceiveBody = z.infer<typeof receiveBody>;
type RequestKind = RequestRow['type'];

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));

const kindWord = (type: string) => t.requests.kind[type as keyof typeof t.requests.kind] ?? type;

function validation(path: string, message: string): AppError {
  return new AppError('VALIDATION_FAILED', { fields: [{ path, message }] });
}

// ---- reading

/** Units of a sale line that earlier approved return requests already took back. */
async function returnedByLine(
  db: Db | Tx,
  lineIds: readonly string[],
  exceptRequestId?: string,
): Promise<Map<string, { approved: number; pending: number }>> {
  const result = new Map<string, { approved: number; pending: number }>();
  if (lineIds.length === 0) return result;
  const rows = await db
    .select({
      lineId: stockRequestItems.orderLineId,
      status: stockRequests.status,
      requestId: stockRequests.id,
      requested: stockRequestItems.requestedQty,
      approved: stockRequestItems.approvedQty,
    })
    .from(stockRequestItems)
    .innerJoin(stockRequests, eq(stockRequests.id, stockRequestItems.requestId))
    .where(
      and(
        eq(stockRequests.type, 'return'),
        inArray(stockRequestItems.orderLineId, [...lineIds]),
        inArray(stockRequests.status, ['pending', 'approved']),
      ),
    );
  for (const row of rows) {
    if (!row.lineId || row.requestId === exceptRequestId) continue;
    const entry = result.get(row.lineId) ?? { approved: 0, pending: 0 };
    if (row.status === 'approved') entry.approved += row.approved ?? 0;
    else entry.pending += row.requested ?? 0;
    result.set(row.lineId, entry);
  }
  return result;
}

export async function toRequestDto(db: Db | Tx, row: RequestRow): Promise<RequestDto> {
  const [meta] = await db
    .select({ outletName: outlets.name, requestedByName: users.fullName })
    .from(outlets)
    .innerJoin(users, eq(users.id, row.requestedBy))
    .where(eq(outlets.id, row.outletId));
  let decidedByName: string | null = null;
  if (row.decidedBy) {
    const [decider] = await db
      .select({ name: users.fullName })
      .from(users)
      .where(eq(users.id, row.decidedBy));
    decidedByName = decider?.name ?? null;
  }
  const items = await db
    .select({
      item: stockRequestItems,
      skuCode: products.skuCode,
      name: products.name,
      lineQty: salesOrderLines.qty,
      receiptNo: salesOrders.receiptNo,
    })
    .from(stockRequestItems)
    .innerJoin(products, eq(products.id, stockRequestItems.productId))
    .leftJoin(salesOrderLines, eq(salesOrderLines.id, stockRequestItems.orderLineId))
    .leftJoin(salesOrders, eq(salesOrders.id, stockRequestItems.orderId))
    .where(eq(stockRequestItems.requestId, row.id))
    .orderBy(products.sortOrder, products.skuCode);

  const balances = new Map<string, number>();
  if (row.type === 'adjustment' && row.status === 'pending') {
    const found = await db
      .select({ productId: stockBalances.productId, qty: stockBalances.qtyOnHand })
      .from(stockBalances)
      .where(
        and(
          eq(stockBalances.outletId, row.outletId),
          inArray(
            stockBalances.productId,
            items.map((i) => i.item.productId),
          ),
        ),
      );
    for (const b of found) balances.set(b.productId, b.qty);
  }
  const returned =
    row.type === 'return'
      ? await returnedByLine(
          db,
          items.flatMap((i) => (i.item.orderLineId ? [i.item.orderLineId] : [])),
          row.id,
        )
      : new Map<string, { approved: number; pending: number }>();

  const itemDtos: RequestItemDto[] = items.map(({ item, skuCode, name, lineQty }) => {
    const onHand = balances.get(item.productId) ?? 0;
    const isPendingAdjustment = row.type === 'adjustment' && row.status === 'pending';
    return {
      id: item.id,
      productId: item.productId,
      skuCode,
      name,
      requestedQty: item.requestedQty,
      approvedQty: item.approvedQty,
      receivedQty: item.receivedQty,
      countedQty: item.countedQty,
      reasonCode: item.reasonCode,
      orderLineId: item.orderLineId,
      condition: item.condition as RequestItemDto['condition'],
      refundAmount: item.refundAmount,
      currentOnHand: isPendingAdjustment ? onHand : null,
      delta: isPendingAdjustment && item.countedQty !== null ? item.countedQty - onHand : null,
      soldQty: row.type === 'return' ? (lineQty ?? null) : null,
      returnedQty:
        row.type === 'return' && item.orderLineId
          ? (returned.get(item.orderLineId)?.approved ?? 0)
          : null,
    };
  });

  return {
    id: row.id,
    type: row.type as RequestDto['type'],
    status: row.status as RequestDto['status'],
    outletId: row.outletId,
    outletName: meta?.outletName ?? '',
    requestedBy: row.requestedBy,
    requestedByName: meta?.requestedByName ?? '',
    note: row.note,
    orderId: items.find((i) => i.item.orderId)?.item.orderId ?? null,
    receiptNo: items.find((i) => i.receiptNo)?.receiptNo ?? null,
    decidedByName,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    decisionNote: row.decisionNote,
    receivedAt: row.receivedAt ? row.receivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    items: itemDtos,
  };
}

export async function getRequest(db: Db, user: SessionUser, id: string): Promise<RequestDto> {
  const [row] = await db.select().from(stockRequests).where(eq(stockRequests.id, id));
  if (!row || (user.role === 'sales' && row.requestedBy !== user.id))
    throw new AppError('NOT_FOUND');
  return toRequestDto(db, row);
}

export async function listRequests(
  db: Db,
  user: SessionUser,
  options: {
    limit: number;
    cursor?: string | undefined;
    status?: string | undefined;
    type?: string | undefined;
    outletId?: string | undefined;
  },
): Promise<{ items: RequestSummaryDto[]; nextCursor: string | null }> {
  const conditions: SQL[] = [];
  if (user.role === 'sales') conditions.push(eq(stockRequests.requestedBy, user.id));
  if (options.status) conditions.push(eq(stockRequests.status, options.status));
  if (options.type) conditions.push(eq(stockRequests.type, options.type));
  if (options.outletId && user.role === 'spv') {
    conditions.push(eq(stockRequests.outletId, options.outletId));
  }
  if (options.cursor) {
    const [at, id] = decodeCursor(options.cursor, 2) as [string, string];
    const before = or(
      lt(stockRequests.createdAt, new Date(at)),
      and(eq(stockRequests.createdAt, new Date(at)), lt(stockRequests.id, id)),
    );
    if (before) conditions.push(before);
  }
  const rows = await db
    .select()
    .from(stockRequests)
    .where(and(...conditions))
    .orderBy(desc(stockRequests.createdAt), desc(stockRequests.id))
    .limit(options.limit + 1);
  const hasMore = rows.length > options.limit;
  const pageRows = hasMore ? rows.slice(0, options.limit) : rows;

  const items: RequestSummaryDto[] = [];
  for (const row of pageRows) {
    const { items: detail, ...summary } = await toRequestDto(db, row);
    items.push({
      ...summary,
      itemCount: detail.length,
      units: detail.reduce((sum, i) => sum + (i.requestedQty ?? i.countedQty ?? 0), 0),
    });
  }
  const last = pageRows[pageRows.length - 1];
  return {
    items,
    nextCursor: hasMore && last ? encodeCursor([last.createdAt.toISOString(), last.id]) : null,
  };
}

// ---- creating

async function loadProducts(tx: Tx, productIds: readonly string[]) {
  const rows = await tx
    .select()
    .from(products)
    .where(inArray(products.id, [...productIds]));
  const byId = new Map(rows.map((p) => [p.id, p]));
  const bad = productIds.filter((id) => !byId.get(id)?.isActive);
  if (bad.length > 0) throw new AppError('PRODUCT_INACTIVE', { productIds: bad });
  return byId;
}

export async function createRequest(
  db: Db,
  context: RequestContext,
  user: SessionUser,
  body: CreateBody,
  now: Date,
): Promise<RequestDto> {
  const requestId = newId();
  // Restock and adjustment are for the outlet the BA works at today.
  const active =
    body.type === 'restock' || body.type === 'adjustment'
      ? await getActiveOutlet(db, user.id, now)
      : null;
  const created = await db.transaction(async (tx) => {
    let outletId: string;
    let note: string | null = null;
    let items: Array<typeof stockRequestItems.$inferInsert> = [];

    if (body.type === 'restock' || body.type === 'adjustment') {
      if (!active) throw new AppError('OUTLET_NOT_ACTIVE');
      if (!active.outlet.stockInitializedAt) throw new AppError('OUTLET_NOT_INITIALIZED');
      outletId = active.outlet.id;
      note = body.note || null;
      const ids = body.items.map((i) => i.productId);
      if (new Set(ids).size !== ids.length) throw validation('items', 'duplicate_product');
      await loadProducts(tx, ids);
      items =
        body.type === 'restock'
          ? body.items.map((i) => ({
              id: newId(),
              requestId,
              productId: i.productId,
              requestedQty: i.qty,
            }))
          : body.items.map((i) => ({
              id: newId(),
              requestId,
              productId: i.productId,
              countedQty: i.countedQty,
              reasonCode: i.reason,
            }));
    } else {
      // void and return both point at one of the BA's own completed sales; the order row is
      // locked so two requests at once cannot both claim the same units.
      const [order] = await tx
        .select()
        .from(salesOrders)
        .where(eq(salesOrders.id, body.orderId))
        .for('update');
      if (!order || order.createdBy !== user.id) throw new AppError('NOT_FOUND');
      if (order.status !== 'completed') throw new AppError('ALREADY_VOIDED');
      outletId = order.outletId;
      const lines = await tx
        .select()
        .from(salesOrderLines)
        .where(eq(salesOrderLines.orderId, order.id));

      if (body.type === 'void') {
        const open = await tx
          .select({ id: stockRequests.id })
          .from(stockRequests)
          .innerJoin(stockRequestItems, eq(stockRequestItems.requestId, stockRequests.id))
          .where(
            and(
              eq(stockRequests.type, 'void'),
              eq(stockRequests.status, 'pending'),
              eq(stockRequestItems.orderId, order.id),
            ),
          )
          .limit(1);
        if (open.length > 0) throw new AppError('CONFLICT', { reason: 'pending' });
        note = body.reason;
        items = lines.map((line) => ({
          id: newId(),
          requestId,
          productId: line.productId,
          requestedQty: line.qty,
          orderId: order.id,
          orderLineId: line.id,
        }));
      } else {
        note = body.note || null;
        const lineById = new Map(lines.map((l) => [l.id, l]));
        const ids = body.items.map((i) => i.orderLineId);
        if (new Set(ids).size !== ids.length) throw validation('items', 'duplicate_line');
        const taken = await returnedByLine(tx, ids);
        items = body.items.map((i) => {
          const line = lineById.get(i.orderLineId);
          if (!line || line.isGift) throw validation('items', 'line_not_returnable');
          const used = taken.get(line.id);
          const available = line.qty - (used?.approved ?? 0) - (used?.pending ?? 0);
          if (i.qty > available) throw new AppError('RETURN_EXCEEDS_SOLD', { available });
          return {
            id: newId(),
            requestId,
            productId: line.productId,
            requestedQty: i.qty,
            orderId: order.id,
            orderLineId: line.id,
            condition: i.condition,
          };
        });
      }
    }

    await tx.insert(stockRequests).values({
      id: requestId,
      type: body.type,
      outletId,
      requestedBy: user.id,
      status: 'pending',
      note,
      createdAt: now,
    });
    await tx.insert(stockRequestItems).values(items);

    const [outlet] = await tx
      .select({ name: outlets.name })
      .from(outlets)
      .where(eq(outlets.id, outletId));
    await notify(tx, await supervisorIds(tx), {
      type: 'request.created',
      title: fill(t.notify.created.title, { kind: kindWord(body.type) }),
      body: fill(t.notify.created.body, { name: user.fullName, outlet: outlet?.name ?? '' }),
      data: { requestId, requestType: body.type },
    });
    await writeAudit(tx, context, {
      action: 'request.create',
      entityType: 'stock_request',
      entityId: requestId,
      after: { type: body.type, outletId, items: items.length },
    });
    const [row] = await tx.select().from(stockRequests).where(eq(stockRequests.id, requestId));
    if (!row) throw new Error('request vanished inside its own transaction');
    return toRequestDto(tx, row);
  });
  return created;
}

// ---- deciding

async function lockPending(tx: Tx, id: string): Promise<RequestRow> {
  const [row] = await tx.select().from(stockRequests).where(eq(stockRequests.id, id)).for('update');
  if (!row) throw new AppError('NOT_FOUND');
  if (row.status !== 'pending') throw new AppError('REQUEST_STATE', { status: row.status });
  return row;
}

export async function approveRequest(
  db: Db,
  context: RequestContext,
  spv: SessionUser,
  id: string,
  body: ApproveBody,
  now: Date,
): Promise<RequestDto> {
  return db.transaction(async (tx) => {
    const request = await lockPending(tx, id);
    const items = await tx
      .select()
      .from(stockRequestItems)
      .where(eq(stockRequestItems.requestId, id));
    const edits = new Map((body.items ?? []).map((i) => [i.itemId, i.approvedQty]));
    for (const itemId of edits.keys()) {
      if (!items.some((i) => i.id === itemId)) throw validation('items', 'unknown_item');
    }
    const kind = request.type as RequestKind;
    let approvedNotice: { title: string; body: string } = {
      title: fill(t.notify.approved.title, { kind: kindWord(kind) }),
      body: t.notify.approved.body,
    };

    if (kind === 'restock') {
      for (const item of items) {
        const approved = edits.get(item.id) ?? item.requestedQty ?? 0;
        await tx
          .update(stockRequestItems)
          .set({ approvedQty: approved })
          .where(eq(stockRequestItems.id, item.id));
      }
      const total = items.reduce((sum, i) => sum + (edits.get(i.id) ?? i.requestedQty ?? 0), 0);
      if (total < 1) throw validation('items', 'all_zero');
      approvedNotice = {
        title: t.notify.approvedRestock.title,
        body: t.notify.approvedRestock.body,
      };
    } else if (kind === 'adjustment') {
      const locked = await lockBalances(
        tx,
        items.map((i) => ({ outletId: request.outletId, productId: i.productId })),
      );
      const movements: MovementInput[] = [];
      for (const item of items) {
        const onHand = locked.get(positionKey(request.outletId, item.productId)) ?? 0;
        const delta = (item.countedQty ?? 0) - onHand;
        if (delta === 0) continue;
        movements.push({
          outletId: request.outletId,
          productId: item.productId,
          type: 'adjustment',
          qtyDelta: delta,
          refType: 'stock_request',
          refId: request.id,
          reason: [item.reasonCode, request.note].filter(Boolean).join(': '),
          createdBy: spv.id,
          at: now,
        });
      }
      await recordMovements(tx, movements);
    } else if (kind === 'void') {
      const orderId = items.find((i) => i.orderId)?.orderId;
      if (!orderId) throw new Error('void request without an order');
      await voidSaleTx(
        tx,
        context,
        spv,
        orderId,
        `Permintaan BA disetujui: ${request.note ?? ''}`.trim(),
        now,
      );
    } else {
      await approveReturn(tx, request, items, edits, spv, now);
    }

    await tx
      .update(stockRequests)
      .set({
        status: 'approved',
        decidedBy: spv.id,
        decidedAt: now,
        decisionNote: body.note || null,
      })
      .where(eq(stockRequests.id, id));
    await notify(tx, [request.requestedBy], {
      type: 'request.approved',
      ...approvedNotice,
      data: { requestId: id, requestType: kind },
    });
    await writeAudit(tx, context, {
      action: 'request.approve',
      entityType: 'stock_request',
      entityId: id,
      before: { status: 'pending' },
      after: { status: 'approved', type: kind },
    });
    const [row] = await tx.select().from(stockRequests).where(eq(stockRequests.id, id));
    if (!row) throw new Error('request vanished inside its own transaction');
    return toRequestDto(tx, row);
  });
}

async function approveReturn(
  tx: Tx,
  request: RequestRow,
  items: Array<typeof stockRequestItems.$inferSelect>,
  edits: Map<string, number>,
  spv: SessionUser,
  now: Date,
): Promise<void> {
  const orderId = items.find((i) => i.orderId)?.orderId;
  if (!orderId) throw new Error('return request without an order');
  // the sale is locked so a void or a second return cannot slip in between check and write
  const [order] = await tx
    .select()
    .from(salesOrders)
    .where(eq(salesOrders.id, orderId))
    .for('update');
  if (!order) throw new AppError('NOT_FOUND');
  if (order.status !== 'completed') throw new AppError('ALREADY_VOIDED');

  const lineIds = items.flatMap((i) => (i.orderLineId ? [i.orderLineId] : []));
  const lines = await tx.select().from(salesOrderLines).where(inArray(salesOrderLines.id, lineIds));
  const lineById = new Map(lines.map((l) => [l.id, l]));
  const taken = await returnedByLine(tx, lineIds, request.id);

  const movements: MovementInput[] = [];
  let totalUnits = 0;
  for (const item of items) {
    const line = item.orderLineId ? lineById.get(item.orderLineId) : undefined;
    if (!line) throw new Error('return item without a line');
    const approved = edits.get(item.id) ?? item.requestedQty ?? 0;
    if (approved > (item.requestedQty ?? 0)) throw validation('items', 'more_than_requested');
    const already = taken.get(line.id)?.approved ?? 0;
    if (approved > line.qty - already) {
      throw new AppError('RETURN_EXCEEDS_SOLD', { available: line.qty - already });
    }
    totalUnits += approved;
    const refund = refundFor(line.lineTotal, line.qty, already, approved);
    await tx
      .update(stockRequestItems)
      .set({ approvedQty: approved, refundAmount: refund })
      .where(eq(stockRequestItems.id, item.id));
    if (approved > 0 && item.condition === 'resalable') {
      movements.push({
        outletId: request.outletId,
        productId: line.productId,
        type: 'return_in',
        qtyDelta: approved,
        refType: 'stock_request',
        refId: request.id,
        createdBy: spv.id,
        at: now,
      });
    }
  }
  if (totalUnits < 1) throw validation('items', 'all_zero');
  await recordMovements(tx, movements);
}

export async function rejectRequest(
  db: Db,
  context: RequestContext,
  spv: SessionUser,
  id: string,
  reason: string,
  now: Date,
): Promise<RequestDto> {
  return db.transaction(async (tx) => {
    const request = await lockPending(tx, id);
    await tx
      .update(stockRequests)
      .set({ status: 'rejected', decidedBy: spv.id, decidedAt: now, decisionNote: reason })
      .where(eq(stockRequests.id, id));
    await notify(tx, [request.requestedBy], {
      type: 'request.rejected',
      title: fill(t.notify.rejected.title, { kind: kindWord(request.type) }),
      body: fill(t.notify.rejected.body, { reason }),
      data: { requestId: id, requestType: request.type },
    });
    await writeAudit(tx, context, {
      action: 'request.reject',
      entityType: 'stock_request',
      entityId: id,
      before: { status: 'pending' },
      after: { status: 'rejected', reason },
    });
    const [row] = await tx.select().from(stockRequests).where(eq(stockRequests.id, id));
    if (!row) throw new Error('request vanished inside its own transaction');
    return toRequestDto(tx, row);
  });
}

export async function cancelRequest(
  db: Db,
  context: RequestContext,
  user: SessionUser,
  id: string,
): Promise<RequestDto> {
  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(stockRequests).where(eq(stockRequests.id, id));
    if (!existing || existing.requestedBy !== user.id) throw new AppError('NOT_FOUND');
    const request = await lockPending(tx, id);
    await tx.update(stockRequests).set({ status: 'cancelled' }).where(eq(stockRequests.id, id));
    await notify(tx, await supervisorIds(tx), {
      type: 'request.cancelled',
      title: fill(t.notify.cancelled.title, { kind: kindWord(request.type) }),
      body: fill(t.notify.cancelled.body, { name: user.fullName }),
      data: { requestId: id, requestType: request.type },
    });
    await writeAudit(tx, context, {
      action: 'request.cancel',
      entityType: 'stock_request',
      entityId: id,
      before: { status: 'pending' },
      after: { status: 'cancelled' },
    });
    const [row] = await tx.select().from(stockRequests).where(eq(stockRequests.id, id));
    if (!row) throw new Error('request vanished inside its own transaction');
    return toRequestDto(tx, row);
  });
}

/** "Terima barang": the BA confirms what really arrived; this posts the restock_in movements. */
export async function receiveRestock(
  db: Db,
  context: RequestContext,
  user: SessionUser,
  id: string,
  body: ReceiveBody,
  now: Date,
): Promise<RequestDto> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(stockRequests)
      .where(eq(stockRequests.id, id))
      .for('update');
    if (!row || row.requestedBy !== user.id) throw new AppError('NOT_FOUND');
    if (row.type !== 'restock' || row.status !== 'approved') {
      throw new AppError('REQUEST_STATE', { status: row.status });
    }
    const items = await tx
      .select()
      .from(stockRequestItems)
      .where(eq(stockRequestItems.requestId, id));
    const given = new Map(body.items.map((i) => [i.itemId, i.receivedQty]));
    if (given.size !== body.items.length) throw validation('items', 'duplicate_item');
    if (
      items.some((i) => !given.has(i.id)) ||
      [...given.keys()].some((k) => !items.some((i) => i.id === k))
    ) {
      throw validation('items', 'every_item_needed');
    }

    const movements: MovementInput[] = [];
    let units = 0;
    let differs = false;
    for (const item of items) {
      const received = given.get(item.id) ?? 0;
      if (received !== (item.approvedQty ?? 0)) differs = true;
      units += received;
      await tx
        .update(stockRequestItems)
        .set({ receivedQty: received })
        .where(eq(stockRequestItems.id, item.id));
      if (received > 0) {
        movements.push({
          outletId: row.outletId,
          productId: item.productId,
          type: 'restock_in',
          qtyDelta: received,
          refType: 'stock_request',
          refId: id,
          createdBy: user.id,
          at: now,
        });
      }
    }
    await recordMovements(tx, movements);
    await tx
      .update(stockRequests)
      .set({ status: 'received', receivedAt: now })
      .where(eq(stockRequests.id, id));

    const [outlet] = await tx
      .select({ name: outlets.name })
      .from(outlets)
      .where(eq(outlets.id, row.outletId));
    await notify(tx, await supervisorIds(tx), {
      type: 'request.received',
      title: fill(t.notify.received.title, { outlet: outlet?.name ?? '' }),
      body: fill(t.notify.received.body, { name: user.fullName, units }),
      data: { requestId: id, requestType: 'restock', differs },
    });
    await writeAudit(tx, context, {
      action: 'request.receive',
      entityType: 'stock_request',
      entityId: id,
      before: { status: 'approved' },
      after: { status: 'received', units, differsFromApproved: differs },
    });
    const [updated] = await tx.select().from(stockRequests).where(eq(stockRequests.id, id));
    if (!updated) throw new Error('request vanished inside its own transaction');
    return toRequestDto(tx, updated);
  });
}
