import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  type SQL,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  type CustomerInput,
  type CustomerRecord,
  judgeCustomer,
  maskPhone,
} from '@/domain/customer';
import { businessDateOf, startOfBusinessDate } from '@/domain/dates';
import { isManagerRole } from '@/domain/enums';
import { AppError } from '@/domain/errors';
import { judgeVoid, mergeSaleLines, resolveOccurredAt } from '@/domain/shift';
import type { CustomerDto, SaleDto, SaleLine } from '@/lib/api-schemas-work';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db, Tx } from '../db/client';
import { PG_UNIQUE_VIOLATION, pgCode } from '../db/errors';
import { newId } from '../db/ids';
import { outlets, products, saleCustomers, saleItems, sales, shifts, users } from '../db/schema';
import { decodeCursor, encodeCursor } from '../http/cursor';
import { getSettings } from './settings';
import { safeRecompute } from './shifts';
import type { Actor } from './users';

const baUser = alias(users, 'ba_user');
const voider = alias(users, 'voider');
const creator = alias(users, 'creator');

/** What this person may read of a sale's customer (see customerDto). */
function customerFor(
  actor: Actor,
  row: { declined: boolean | null; name: string | null; phone: string | null } | null,
): CustomerDto {
  if (!row) return { status: 'NONE', name: null, phone: null };
  if (row.declined) return { status: 'DECLINED', name: null, phone: null };
  if (isManagerRole(actor.role)) return { status: 'RECORDED', name: row.name, phone: row.phone };
  if (actor.role === 'BA') {
    return { status: 'RECORDED', name: row.name, phone: row.phone ? maskPhone(row.phone) : null };
  }
  return { status: 'RECORDED', name: null, phone: null };
}

async function toSaleDtos(
  db: Db | Tx,
  actor: Actor,
  condition: SQL | undefined,
  limit?: number,
  order = true,
): Promise<SaleDto[]> {
  const query = db
    .select({
      sale: sales,
      baName: baUser.fullName,
      outletName: outlets.name,
      voiderName: voider.fullName,
      creatorName: creator.fullName,
      customerDeclined: saleCustomers.declined,
      customerName: saleCustomers.name,
      customerPhone: saleCustomers.phone,
      customerSaleId: saleCustomers.saleId,
    })
    .from(sales)
    .innerJoin(baUser, eq(baUser.id, sales.baId))
    .innerJoin(outlets, eq(outlets.id, sales.outletId))
    .innerJoin(creator, eq(creator.id, sales.createdBy))
    .leftJoin(voider, eq(voider.id, sales.voidedBy))
    .leftJoin(saleCustomers, eq(saleCustomers.saleId, sales.id))
    .where(condition);
  const rows = await (order ? query.orderBy(desc(sales.serverTime), desc(sales.id)) : query).limit(
    limit ?? 1000,
  );
  if (rows.length === 0) return [];

  const items = await db
    .select({
      saleId: saleItems.saleId,
      productId: saleItems.productId,
      productName: products.name,
      range: products.range,
      qty: saleItems.qty,
    })
    .from(saleItems)
    .innerJoin(products, eq(products.id, saleItems.productId))
    .where(
      inArray(
        saleItems.saleId,
        rows.map((r) => r.sale.id),
      ),
    );
  const bySale = new Map<string, typeof items>();
  for (const item of items) {
    const list = bySale.get(item.saleId) ?? [];
    list.push(item);
    bySale.set(item.saleId, list);
  }

  return rows.map((row) => {
    const { sale, baName, outletName, voiderName, creatorName } = row;
    const lines = (bySale.get(sale.id) ?? []).map(({ saleId: _saleId, ...line }) => line);
    return {
      id: sale.id,
      baId: sale.baId,
      baName,
      outletId: sale.outletId,
      outletName,
      shiftId: sale.shiftId,
      businessDate: sale.businessDate,
      serverTime: sale.serverTime.toISOString(),
      clientTime: sale.clientTime ? sale.clientTime.toISOString() : null,
      items: lines,
      units: lines.reduce((sum, l) => sum + l.qty, 0),
      voidedAt: sale.voidedAt ? sale.voidedAt.toISOString() : null,
      voidReason: sale.voidReason,
      voidedByName: voiderName,
      correctedFrom: sale.correctedFrom,
      createdByName: creatorName,
      customer: customerFor(
        actor,
        row.customerSaleId
          ? {
              declined: row.customerDeclined,
              name: row.customerName,
              phone: row.customerPhone,
            }
          : null,
      ),
    };
  });
}

export async function getSale(db: Db, actor: Actor, id: string): Promise<SaleDto> {
  const [dto] = await toSaleDtos(db, actor, eq(sales.id, id), 1);
  if (!dto || (actor.role === 'BA' && dto.baId !== actor.id)) throw new AppError('NOT_FOUND');
  return dto;
}

/** Cleans the customer entry of a request, or refuses it naming the field. */
function checkCustomer(input: CustomerInput | undefined): CustomerRecord | null {
  if (!input) return null;
  const verdict = judgeCustomer(input);
  if (!verdict.ok) {
    throw new AppError('VALIDATION_FAILED', {
      fields: [{ path: `customer.${verdict.problem.field}`, message: verdict.problem.message }],
    });
  }
  return verdict.record;
}

/** Merges repeated products and checks they exist, are active and within the quantity limit. */
async function checkLines(tx: Db | Tx, lines: SaleLine[], maxQty: number): Promise<SaleLine[]> {
  const merged = mergeSaleLines(lines);
  const found = await tx
    .select({ id: products.id, isActive: products.isActive })
    .from(products)
    .where(
      inArray(
        products.id,
        merged.map((l) => l.productId),
      ),
    );
  const state = new Map(found.map((p) => [p.id, p.isActive]));
  const inactive = merged.filter((l) => state.get(l.productId) !== true).map((l) => l.productId);
  if (inactive.length > 0) throw new AppError('PRODUCT_INACTIVE', { productIds: inactive });
  const tooMany = merged.filter((l) => l.qty > maxQty);
  if (tooMany.length > 0) {
    throw new AppError('VALIDATION_FAILED', {
      fields: tooMany.map((l) => ({ path: `items.${l.productId}.qty`, message: 'too_large' })),
    });
  }
  return merged;
}

async function insertSale(
  tx: Tx,
  input: {
    clientUuid: string;
    shift: typeof shifts.$inferSelect;
    lines: SaleLine[];
    serverTime: Date;
    clientTime: Date | null;
    occurredAt: Date;
    createdBy: string;
    correctedFrom?: string;
    customer?: CustomerRecord | null;
    /** Unit prices an imported sale carries (D180), per product. Never from a request. */
    keptPrices?: Map<string, number>;
  },
): Promise<string> {
  const id = newId();
  await tx.insert(sales).values({
    id,
    clientUuid: input.clientUuid,
    shiftId: input.shift.id,
    baId: input.shift.baId,
    outletId: input.shift.outletId,
    businessDate: input.shift.businessDate,
    serverTime: input.serverTime,
    clientTime: input.clientTime,
    occurredAt: input.occurredAt,
    createdBy: input.createdBy,
    correctedFrom: input.correctedFrom ?? null,
    isDummy: input.shift.isDummy,
  });
  await tx.insert(saleItems).values(
    input.lines.map((l) => ({
      id: newId(),
      saleId: id,
      productId: l.productId,
      qty: l.qty,
      unitPriceIdr: input.keptPrices?.get(l.productId) ?? null,
    })),
  );
  if (input.customer) {
    await tx.insert(saleCustomers).values({
      saleId: id,
      declined: input.customer.declined,
      name: input.customer.declined ? null : input.customer.name,
      phone: input.customer.declined ? null : input.customer.phone,
      recordedAt: input.serverTime,
    });
  }
  return id;
}

/**
 * Records one customer's purchase for the signed in DA. The server decides which work day it
 * belongs to (from the event time) and refuses when that day was not opened or is already closed.
 * Idempotent on the client id: a retry returns the sale that already exists.
 */
export async function createSale(
  db: Db,
  context: RequestContext,
  actor: Actor,
  input: {
    clientUuid: string;
    clientTime?: Date | undefined;
    customer?: CustomerInput | undefined;
    items: SaleLine[];
  },
  now: Date,
): Promise<SaleDto> {
  const [dupe] = await db
    .select({ id: sales.id, baId: sales.baId })
    .from(sales)
    .where(eq(sales.clientUuid, input.clientUuid));
  if (dupe) {
    if (dupe.baId !== actor.id) throw new AppError('CONFLICT', { field: 'clientUuid' });
    return getSale(db, actor, dupe.id);
  }

  const settings = await getSettings(db);
  const customer = checkCustomer(input.customer);
  const { occurredAt } = resolveOccurredAt(input.clientTime ?? null, now);
  const date = businessDateOf(occurredAt);

  try {
    const result = await db.transaction(async (tx) => {
      const [shift] = await tx
        .select()
        .from(shifts)
        .where(and(eq(shifts.baId, actor.id), eq(shifts.businessDate, date)))
        .for('share');
      if (!shift) throw new AppError('SHIFT_NOT_OPEN');
      if (shift.status !== 'OPEN') throw new AppError('SHIFT_CLOSED');
      const lines = await checkLines(tx, input.items, settings.max_sale_item_qty);
      const id = await insertSale(tx, {
        clientUuid: input.clientUuid,
        shift,
        lines,
        serverTime: now,
        clientTime: input.clientTime ?? null,
        occurredAt,
        createdBy: actor.id,
        customer,
      });
      await writeAudit(tx, context, {
        action: 'sale.created',
        entityType: 'sale',
        entityId: id,
        // the phone number never goes into the audit log, only whether a customer was recorded
        after: {
          shiftId: shift.id,
          units: lines.reduce((s, l) => s + l.qty, 0),
          customer: customer ? (customer.declined ? 'declined' : 'recorded') : 'none',
        },
      });
      return { id, shiftId: shift.id };
    });
    await safeRecompute(db, result.shiftId, now);
    return getSale(db, actor, result.id);
  } catch (error) {
    if (pgCode(error) === PG_UNIQUE_VIOLATION) {
      const [again] = await db
        .select({ id: sales.id, baId: sales.baId })
        .from(sales)
        .where(eq(sales.clientUuid, input.clientUuid));
      if (again && again.baId === actor.id) return getSale(db, actor, again.id);
    }
    throw error;
  }
}

/** The event time of a sale a Manager adds to a work day: now for today, else noon of that day. */
function managerEventTime(businessDate: string, now: Date): Date {
  return businessDateOf(now) === businessDate
    ? now
    : new Date(startOfBusinessDate(businessDate as never).getTime() + 12 * 60 * 60 * 1000);
}

/** Manager only: adds a sale to a DA's work day, open or closed, with a reason. */
export async function createSaleForShift(
  db: Db,
  context: RequestContext,
  actor: Actor,
  input: {
    shiftId: string;
    items: SaleLine[];
    reason: string;
    customer?: CustomerInput | undefined;
  },
  now: Date,
): Promise<SaleDto> {
  const settings = await getSettings(db);
  const customer = checkCustomer(input.customer);
  const id = await db.transaction(async (tx) => {
    const [shift] = await tx.select().from(shifts).where(eq(shifts.id, input.shiftId)).for('share');
    if (!shift) throw new AppError('NOT_FOUND');
    const lines = await checkLines(tx, input.items, settings.max_sale_item_qty);
    const saleId = await insertSale(tx, {
      clientUuid: newId(),
      shift,
      lines,
      serverTime: now,
      clientTime: null,
      occurredAt: managerEventTime(shift.businessDate, now),
      createdBy: actor.id,
      customer,
    });
    await writeAudit(tx, context, {
      action: 'sale.created_by_manager',
      entityType: 'sale',
      entityId: saleId,
      after: { shiftId: shift.id, baId: shift.baId, units: lines.reduce((s, l) => s + l.qty, 0) },
      reason: input.reason,
    });
    return saleId;
  });
  await safeRecompute(db, input.shiftId, now);
  return getSale(db, actor, id);
}

/**
 * Voids a sale. A DA can void their own sale on the day it belongs to: without a reason inside the
 * cancel window, with one after it. A Manager can void any sale, always with a reason.
 */
export async function voidSale(
  db: Db,
  context: RequestContext,
  actor: Actor,
  saleId: string,
  reason: string | undefined,
  now: Date,
): Promise<SaleDto> {
  const settings = await getSettings(db);
  const shiftId = await db.transaction(async (tx) => {
    const [sale] = await tx.select().from(sales).where(eq(sales.id, saleId)).for('update');
    if (!sale) throw new AppError('NOT_FOUND');
    const verdict = judgeVoid({
      actor: isManagerRole(actor.role) ? 'MANAGER' : 'BA',
      actorIsOwner: sale.baId === actor.id,
      saleBusinessDate: sale.businessDate as never,
      voided: sale.voidedAt !== null,
      serverTime: sale.serverTime,
      now,
      cancelWindowMinutes: settings.cancel_window_minutes,
    });
    if (!verdict.ok) {
      if (verdict.reason === 'already_voided') throw new AppError('ALREADY_VOIDED');
      throw new AppError('VOID_NOT_ALLOWED', { reason: verdict.reason });
    }
    if (verdict.needsReason && !reason) {
      throw new AppError('VALIDATION_FAILED', {
        fields: [{ path: 'reason', message: 'required' }],
      });
    }
    const text = reason ?? 'Dibatalkan oleh DA';
    await tx
      .update(sales)
      .set({ voidedAt: now, voidReason: text, voidedBy: actor.id })
      .where(eq(sales.id, saleId));
    await writeAudit(tx, context, {
      action: 'sale.voided',
      entityType: 'sale',
      entityId: saleId,
      before: { voided: false },
      after: { voided: true },
      reason: text,
    });
    return sale.shiftId;
  });
  await safeRecompute(db, shiftId, now);
  return getSale(db, actor, saleId);
}

/**
 * Manager only: fixes a wrong sale by voiding it and recording the right one in the same work day,
 * linked to the original. The original is never edited.
 */
export async function correctSale(
  db: Db,
  context: RequestContext,
  actor: Actor,
  saleId: string,
  input: { items: SaleLine[]; reason: string },
  now: Date,
): Promise<SaleDto> {
  const settings = await getSettings(db);
  const out = await db.transaction(async (tx) => {
    const [sale] = await tx.select().from(sales).where(eq(sales.id, saleId)).for('update');
    if (!sale) throw new AppError('NOT_FOUND');
    if (sale.voidedAt) throw new AppError('ALREADY_VOIDED');
    const [shift] = await tx.select().from(shifts).where(eq(shifts.id, sale.shiftId));
    if (!shift) throw new AppError('NOT_FOUND');
    const lines = await checkLines(tx, input.items, settings.max_sale_item_qty);
    // the replacement keeps the customer of the original: the person did not change
    const [original] = await tx
      .select()
      .from(saleCustomers)
      .where(eq(saleCustomers.saleId, saleId));
    const customer: CustomerRecord | null = original
      ? original.declined || !original.name || !original.phone
        ? { declined: true }
        : { declined: false, name: original.name, phone: original.phone }
      : null;
    // an imported price belongs to the sale, so the replacement keeps it for the same product
    const priced = await tx
      .select({ productId: saleItems.productId, unitPriceIdr: saleItems.unitPriceIdr })
      .from(saleItems)
      .where(and(eq(saleItems.saleId, saleId), isNotNull(saleItems.unitPriceIdr)))
      .orderBy(saleItems.unitPriceIdr);
    const keptPrices = new Map(priced.map((l) => [l.productId, l.unitPriceIdr as number]));

    await tx
      .update(sales)
      .set({ voidedAt: now, voidReason: `Koreksi: ${input.reason}`, voidedBy: actor.id })
      .where(eq(sales.id, saleId));
    const replacement = await insertSale(tx, {
      clientUuid: newId(),
      shift,
      lines,
      serverTime: now,
      clientTime: null,
      occurredAt: sale.occurredAt,
      createdBy: actor.id,
      correctedFrom: saleId,
      customer,
      keptPrices,
    });
    await writeAudit(tx, context, {
      action: 'sale.corrected',
      entityType: 'sale',
      entityId: saleId,
      before: { saleId },
      after: { replacementId: replacement, units: lines.reduce((s, l) => s + l.qty, 0) },
      reason: input.reason,
    });
    return { replacement, shiftId: shift.id };
  });
  await safeRecompute(db, out.shiftId, now);
  return getSale(db, actor, out.replacement);
}

export type SaleFilters = {
  actor: Actor;
  from?: string | undefined;
  to?: string | undefined;
  baId?: string | undefined;
  outletId?: string | undefined;
  regionId?: string | undefined;
  voided: 'include' | 'only' | 'exclude';
  q?: string | undefined;
  limit: number;
  cursor?: string | undefined;
};

/** One line of the sales log file: a sale item with its sale, ready to write. */
export type SalesLogRow = {
  businessDate: string;
  serverTime: string;
  baName: string;
  outletName: string;
  productName: string;
  qty: number;
  voided: boolean;
  voidReason: string | null;
  /** When the device saw the sale (ISO), when the server stored it is serverTime. */
  clientTime: string | null;
  createdByName: string;
  /** NONE for sales from before the customer step or entered by a Manager without it. */
  customerStatus: 'RECORDED' | 'DECLINED' | 'NONE';
  customerName: string | null;
  customerPhone: string | null;
};

/** Most lines one download may hold. A year of this team's sales is about a third of it. */
export const MAX_SALES_LOG_ROWS = 100_000;

/**
 * Every sale item in the filter, newest first, in ONE query (the screen's paged list takes one
 * query per hundred sales, which is slow for a year). Staff only: the caller has checked the role.
 */
export async function salesLogRows(
  db: Db,
  filters: Pick<SaleFilters, 'from' | 'to' | 'baId' | 'outletId' | 'regionId'>,
): Promise<SalesLogRow[]> {
  const conditions: SQL[] = [];
  if (filters.baId) conditions.push(eq(sales.baId, filters.baId));
  if (filters.from) conditions.push(gte(sales.businessDate, filters.from));
  if (filters.to) conditions.push(lte(sales.businessDate, filters.to));
  if (filters.outletId) conditions.push(eq(sales.outletId, filters.outletId));
  if (filters.regionId) conditions.push(eq(outlets.regionId, filters.regionId));
  const rows = await db
    .select({
      businessDate: sales.businessDate,
      serverTime: sales.serverTime,
      baName: baUser.fullName,
      outletName: outlets.name,
      productName: products.name,
      qty: saleItems.qty,
      voidedAt: sales.voidedAt,
      voidReason: sales.voidReason,
      clientTime: sales.clientTime,
      createdByName: creator.fullName,
      customerSaleId: saleCustomers.saleId,
      customerDeclined: saleCustomers.declined,
      customerName: saleCustomers.name,
      customerPhone: saleCustomers.phone,
    })
    .from(saleItems)
    .innerJoin(sales, eq(sales.id, saleItems.saleId))
    .innerJoin(baUser, eq(baUser.id, sales.baId))
    .innerJoin(outlets, eq(outlets.id, sales.outletId))
    .innerJoin(products, eq(products.id, saleItems.productId))
    .innerJoin(creator, eq(creator.id, sales.createdBy))
    .leftJoin(saleCustomers, eq(saleCustomers.saleId, sales.id))
    .where(and(...conditions))
    .orderBy(desc(sales.serverTime), desc(sales.id), asc(products.sortOrder))
    .limit(MAX_SALES_LOG_ROWS + 1);
  if (rows.length > MAX_SALES_LOG_ROWS) {
    throw new AppError('VALIDATION_FAILED', {
      fields: [{ path: 'range', message: 'too_large' }],
    });
  }
  return rows.map((r) => ({
    businessDate: r.businessDate,
    serverTime: r.serverTime.toISOString(),
    baName: r.baName,
    outletName: r.outletName,
    productName: r.productName,
    qty: r.qty,
    voided: r.voidedAt !== null,
    voidReason: r.voidReason,
    clientTime: r.clientTime ? r.clientTime.toISOString() : null,
    createdByName: r.createdByName,
    customerStatus: !r.customerSaleId ? 'NONE' : r.customerDeclined ? 'DECLINED' : 'RECORDED',
    customerName: r.customerName,
    customerPhone: r.customerPhone,
  }));
}

export async function listSales(
  db: Db,
  filters: SaleFilters,
): Promise<{ items: SaleDto[]; nextCursor: string | null }> {
  const conditions: SQL[] = [];
  if (filters.actor.role === 'BA') conditions.push(eq(sales.baId, filters.actor.id));
  else if (filters.baId) conditions.push(eq(sales.baId, filters.baId));
  if (filters.from) conditions.push(gte(sales.businessDate, filters.from));
  if (filters.to) conditions.push(lte(sales.businessDate, filters.to));
  if (filters.outletId) conditions.push(eq(sales.outletId, filters.outletId));
  if (filters.regionId) conditions.push(eq(outlets.regionId, filters.regionId));
  if (filters.voided === 'only') conditions.push(isNotNull(sales.voidedAt));
  if (filters.voided === 'exclude') conditions.push(isNull(sales.voidedAt));
  if (filters.cursor) {
    const [time, id] = decodeCursor(filters.cursor, 2) as [string, string];
    const after = or(
      lt(sales.serverTime, new Date(time)),
      and(eq(sales.serverTime, new Date(time)), lt(sales.id, id)),
    );
    if (after) conditions.push(after);
  }
  const rows = await toSaleDtos(db, filters.actor, and(...conditions), filters.limit + 1);
  const hasMore = rows.length > filters.limit;
  const pageRows = hasMore ? rows.slice(0, filters.limit) : rows;
  const last = pageRows[pageRows.length - 1];
  return {
    items: pageRows,
    nextCursor: hasMore && last ? encodeCursor([last.serverTime, last.id]) : null,
  };
}
