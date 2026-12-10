import { and, asc, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import { parseBusinessDate } from '@/domain/dates';
import { isStaffRole } from '@/domain/enums';
import { AppError } from '@/domain/errors';
import { checkEvent, PROMO_TYPES, type PromoType } from '@/domain/events';
import type { EventBody, EventDto, EventOptionsDto } from '@/lib/api-schemas-events';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db, Tx } from '../db/client';
import { newId } from '../db/ids';
import {
  outlets,
  products,
  promoEventDiscounts,
  promoEventOutlets,
  promoEvents,
  regions,
  users,
} from '../db/schema';
import { checkRange } from './analytics';
import type { Actor } from './users';
import { workplacesOf } from './workplaces';

/*
 * The event and promo calendar (D173). Staff see and change every event. A DA sees events of the stores
 * they work at, adds events only for those stores, and changes or removes only the ones they added.
 * Events are for analysis only: nothing here touches a price, a sale, a KPI or a target.
 */

function problem(path: string, message: string): never {
  throw new AppError('VALIDATION_FAILED', { fields: [{ path, message }] });
}

/** The stores a person may use in the calendar: null means every store. */
async function storeScope(db: Db | Tx, actor: Actor): Promise<Set<string> | null> {
  if (isStaffRole(actor.role)) return null;
  const places = await workplacesOf(db, actor.id);
  return new Set(places.outlets.map((o) => o.id));
}

const canEdit = (actor: Actor, createdBy: string) =>
  isStaffRole(actor.role) || actor.id === createdBy;

async function loadEvents(
  db: Db | Tx,
  actor: Actor,
  where: ReturnType<typeof and>,
): Promise<EventDto[]> {
  const rows = await db
    .select({ event: promoEvents, createdByName: users.fullName })
    .from(promoEvents)
    .innerJoin(users, eq(users.id, promoEvents.createdBy))
    .where(and(isNull(promoEvents.deletedAt), where))
    .orderBy(asc(promoEvents.startDate), asc(promoEvents.name));
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.event.id);
  const scope = await storeScope(db, actor);
  const [stores, discounts] = await Promise.all([
    db
      .select({ eventId: promoEventOutlets.eventId, id: outlets.id, name: outlets.name })
      .from(promoEventOutlets)
      .innerJoin(outlets, eq(outlets.id, promoEventOutlets.outletId))
      .where(inArray(promoEventOutlets.eventId, ids))
      .orderBy(asc(outlets.name)),
    db
      .select({
        eventId: promoEventDiscounts.eventId,
        productId: products.id,
        productName: products.name,
        percent: promoEventDiscounts.percent,
      })
      .from(promoEventDiscounts)
      .innerJoin(products, eq(products.id, promoEventDiscounts.productId))
      .where(inArray(promoEventDiscounts.eventId, ids))
      .orderBy(asc(products.sortOrder), asc(products.name)),
  ]);

  const result: EventDto[] = [];
  for (const { event, createdByName } of rows) {
    const mine = stores.filter((s) => s.eventId === event.id && (scope?.has(s.id) ?? true));
    // a DA sees only events at their own stores, and their own events even after a store changed
    if (scope && mine.length === 0 && event.createdBy !== actor.id) continue;
    result.push({
      id: event.id,
      name: event.name,
      startDate: event.startDate,
      endDate: event.endDate,
      note: event.note,
      promoTypes: event.promoTypes as PromoType[],
      otherPromo: event.otherPromo,
      outlets: mine.map((s) => ({ id: s.id, name: s.name })),
      discounts: discounts
        .filter((d) => d.eventId === event.id)
        .map((d) => ({ productId: d.productId, productName: d.productName, percent: d.percent })),
      createdByName,
      createdAt: event.createdAt.toISOString(),
      canEdit: canEdit(actor, event.createdBy),
    });
  }
  return result;
}

/** Events that touch the period, as this person may see them. */
export async function listEvents(
  db: Db,
  actor: Actor,
  from: string,
  to: string,
): Promise<EventDto[]> {
  const range = checkRange(from, to);
  return loadEvents(
    db,
    actor,
    and(lte(promoEvents.startDate, range.to), gte(promoEvents.endDate, range.from)),
  );
}

export async function eventOptions(db: Db, actor: Actor): Promise<EventOptionsDto> {
  const scope = await storeScope(db, actor);
  const [stores, items] = await Promise.all([
    db
      .select({ id: outlets.id, name: outlets.name, city: outlets.city, regionName: regions.name })
      .from(outlets)
      .innerJoin(regions, eq(regions.id, outlets.regionId))
      .where(eq(outlets.isActive, true))
      .orderBy(asc(regions.name), asc(outlets.name)),
    db
      .select({ id: products.id, name: products.name, range: products.range })
      .from(products)
      .where(eq(products.isActive, true))
      .orderBy(asc(products.sortOrder), asc(products.name)),
  ]);
  return { outlets: stores.filter((s) => scope?.has(s.id) ?? true), products: items };
}

/** Checks the body against the rules and the person's stores, and returns what to write. */
async function validate(tx: Tx, actor: Actor, body: EventBody) {
  try {
    parseBusinessDate(body.startDate);
    parseBusinessDate(body.endDate);
  } catch {
    problem('startDate', 'bad_date');
  }
  const active = await tx
    .select({ id: products.id })
    .from(products)
    .where(eq(products.isActive, true));
  const found = checkEvent(
    {
      startDate: body.startDate,
      endDate: body.endDate,
      promoTypes: body.promoTypes,
      otherPromo: body.otherPromo ?? null,
      discounts: body.discounts,
    },
    active.map((p) => p.id),
  );
  if (found) problem(found.field, found.problem);

  const outletIds = [...new Set(body.outletIds)];
  const scope = await storeScope(tx, actor);
  if (scope && outletIds.some((id) => !scope.has(id))) throw new AppError('OUTLET_NOT_ALLOWED');
  const known = await tx
    .select({ id: outlets.id })
    .from(outlets)
    .where(inArray(outlets.id, outletIds));
  if (known.length !== outletIds.length) problem('outletIds', 'unknown');

  const discounts = body.promoTypes.includes('DISKON') ? body.discounts : [];
  if (discounts.length > 0) {
    const ids = discounts.map((d) => d.productId);
    const real = await tx
      .select({ id: products.id })
      .from(products)
      .where(inArray(products.id, ids));
    if (real.length !== ids.length) problem('discounts', 'unknown_product');
  }
  const promoTypes = PROMO_TYPES.filter((type) => body.promoTypes.includes(type));
  return {
    row: {
      name: body.name,
      startDate: body.startDate,
      endDate: body.endDate,
      note: body.note || null,
      promoTypes: [...promoTypes],
      otherPromo: promoTypes.includes('LAINNYA') ? (body.otherPromo ?? null) : null,
    },
    outletIds,
    discounts,
  };
}

async function writeChildren(
  tx: Tx,
  eventId: string,
  outletIds: string[],
  discounts: EventBody['discounts'],
) {
  await tx.insert(promoEventOutlets).values(outletIds.map((outletId) => ({ eventId, outletId })));
  if (discounts.length > 0) {
    await tx
      .insert(promoEventDiscounts)
      .values(discounts.map((d) => ({ eventId, productId: d.productId, percent: d.percent })));
  }
}

async function one(db: Db, actor: Actor, id: string): Promise<EventDto> {
  const [event] = await loadEvents(db, actor, and(eq(promoEvents.id, id)));
  if (!event) throw new AppError('NOT_FOUND');
  return event;
}

export async function createEvent(
  db: Db,
  context: RequestContext,
  actor: Actor,
  body: EventBody,
  extra: { isDummy?: boolean } = {},
): Promise<EventDto> {
  const id = newId();
  await db.transaction(async (tx) => {
    const next = await validate(tx, actor, body);
    await tx
      .insert(promoEvents)
      .values({ id, ...next.row, createdBy: actor.id, isDummy: extra.isDummy ?? false });
    await writeChildren(tx, id, next.outletIds, next.discounts);
    await writeAudit(tx, context, {
      action: 'event.created',
      entityType: 'event',
      entityId: id,
      after: { ...next.row, outlets: next.outletIds.length, discounts: next.discounts.length },
    });
  });
  return one(db, actor, id);
}

/** The live event, locked, after checking that this person may change it. */
async function lockOwn(tx: Tx, actor: Actor, id: string) {
  const [row] = await tx.select().from(promoEvents).where(eq(promoEvents.id, id)).for('update');
  if (!row || row.deletedAt) throw new AppError('NOT_FOUND');
  if (!canEdit(actor, row.createdBy)) throw new AppError('FORBIDDEN');
  return row;
}

export async function updateEvent(
  db: Db,
  context: RequestContext,
  actor: Actor,
  id: string,
  body: EventBody,
  now: Date,
): Promise<EventDto> {
  await db.transaction(async (tx) => {
    const before = await lockOwn(tx, actor, id);
    const next = await validate(tx, actor, body);
    await tx
      .update(promoEvents)
      .set({ ...next.row, updatedAt: now })
      .where(eq(promoEvents.id, id));
    await tx.delete(promoEventOutlets).where(eq(promoEventOutlets.eventId, id));
    await tx.delete(promoEventDiscounts).where(eq(promoEventDiscounts.eventId, id));
    await writeChildren(tx, id, next.outletIds, next.discounts);
    await writeAudit(tx, context, {
      action: 'event.updated',
      entityType: 'event',
      entityId: id,
      before: {
        name: before.name,
        startDate: before.startDate,
        endDate: before.endDate,
        note: before.note,
        promoTypes: before.promoTypes,
        otherPromo: before.otherPromo,
      },
      after: { ...next.row, outlets: next.outletIds.length, discounts: next.discounts.length },
    });
  });
  return one(db, actor, id);
}

export async function removeEvent(
  db: Db,
  context: RequestContext,
  actor: Actor,
  id: string,
  now: Date,
): Promise<void> {
  await db.transaction(async (tx) => {
    const before = await lockOwn(tx, actor, id);
    await tx
      .update(promoEvents)
      .set({ deletedAt: now, deletedBy: actor.id })
      .where(eq(promoEvents.id, id));
    await writeAudit(tx, context, {
      action: 'event.removed',
      entityType: 'event',
      entityId: id,
      before: { name: before.name, startDate: before.startDate, endDate: before.endDate },
    });
  });
}
