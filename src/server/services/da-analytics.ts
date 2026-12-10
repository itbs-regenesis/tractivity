import { and, asc, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import { type SaleLineRow, summarizeDa, type WorkDayRow } from '@/domain/da-analytics';
import { AppError } from '@/domain/errors';
import type { PromoType } from '@/domain/events';
import type { DaAnalyticsDto } from '@/lib/api-schemas-analytics';
import type { Db } from '../db/client';
import { priceOnSaleDay } from '../db/price';
import {
  outlets,
  products,
  promoEventOutlets,
  promoEvents,
  saleItems,
  sales,
  shifts,
  users,
} from '../db/schema';
import { checkRange } from './analytics';

/*
 * One DA over a period (D174). The DA reads their own; staff read any DA. Values are quantities at the
 * list price of each day; events at the DA's stores are listed beside them so a jump can be explained.
 */
export async function daAnalytics(
  db: Db,
  baId: string,
  from: string,
  to: string,
): Promise<DaAnalyticsDto> {
  const range = checkRange(from, to);
  const [person] = await db
    .select({ name: users.fullName, role: users.role })
    .from(users)
    .where(eq(users.id, baId));
  if (person?.role !== 'BA') throw new AppError('NOT_FOUND');

  const [lineRows, dayRows] = await Promise.all([
    db
      .select({
        saleId: sales.id,
        businessDate: sales.businessDate,
        serverTime: sales.serverTime,
        outletId: sales.outletId,
        outletName: outlets.name,
        productId: saleItems.productId,
        productName: products.name,
        qty: saleItems.qty,
        priceIdr: priceOnSaleDay,
        voidedAt: sales.voidedAt,
      })
      .from(sales)
      .innerJoin(saleItems, eq(saleItems.saleId, sales.id))
      .innerJoin(products, eq(products.id, saleItems.productId))
      .innerJoin(outlets, eq(outlets.id, sales.outletId))
      .where(
        and(
          eq(sales.baId, baId),
          gte(sales.businessDate, range.from),
          lte(sales.businessDate, range.to),
        ),
      )
      .orderBy(asc(sales.serverTime), asc(products.sortOrder)),
    db
      .select({
        businessDate: shifts.businessDate,
        outletId: shifts.outletId,
        outletName: outlets.name,
      })
      .from(shifts)
      .innerJoin(outlets, eq(outlets.id, shifts.outletId))
      .where(
        and(
          eq(shifts.baId, baId),
          gte(shifts.businessDate, range.from),
          lte(shifts.businessDate, range.to),
        ),
      ),
  ]);

  const lines: SaleLineRow[] = lineRows.map(({ voidedAt, serverTime, ...row }) => ({
    ...row,
    serverTime: serverTime.toISOString(),
    voided: voidedAt !== null,
  }));
  const days: WorkDayRow[] = dayRows;
  const figures = summarizeDa(lines, days);

  const storeIds = figures.stores.map((s) => s.outletId);
  const eventRows =
    storeIds.length === 0
      ? []
      : await db
          .select({ event: promoEvents, outletName: outlets.name })
          .from(promoEvents)
          .innerJoin(promoEventOutlets, eq(promoEventOutlets.eventId, promoEvents.id))
          .innerJoin(outlets, eq(outlets.id, promoEventOutlets.outletId))
          .where(
            and(
              isNull(promoEvents.deletedAt),
              lte(promoEvents.startDate, range.to),
              gte(promoEvents.endDate, range.from),
              inArray(promoEventOutlets.outletId, storeIds),
            ),
          )
          .orderBy(asc(promoEvents.startDate), asc(promoEvents.name));
  const events = new Map<string, DaAnalyticsDto['events'][number]>();
  for (const { event, outletName } of eventRows) {
    const entry = events.get(event.id) ?? {
      id: event.id,
      name: event.name,
      startDate: event.startDate,
      endDate: event.endDate,
      promoTypes: event.promoTypes as PromoType[],
      outlets: [],
    };
    entry.outlets.push(outletName);
    events.set(event.id, entry);
  }

  return {
    baId,
    baName: person.name,
    from: range.from,
    to: range.to,
    ...figures,
    events: [...events.values()],
  };
}
