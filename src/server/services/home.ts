import { and, eq, sql } from 'drizzle-orm';
import { businessDateOf, yearMonthOf } from '@/domain/dates';
import type { HomeDto } from '@/lib/api-schemas-targets';
import type { Db } from '../db/client';
import { stockRequests } from '../db/schema';
import { unreadCount } from './notifications';
import { listStock } from './stock';
import { getSummary } from './targets';

const LOW_STOCK_SHOWN = 5;

/**
 * Everything the BA home shows in one call: today's sales, the month's target rings and pace, the
 * SKUs to push, low stock at the outlet and the BA's own open requests. Targets and sales belong
 * to the BA; stock belongs to the outlet (the two are separate parts of the answer).
 */
export async function buildHome(
  db: Db,
  user: { id: string },
  outlet: { id: string; name: string },
  now: Date,
): Promise<HomeDto> {
  const today = businessDateOf(now);
  const month = yearMonthOf(now);

  const [todayRows, target, stock, pending, toReceive, unread] = await Promise.all([
    db.execute<{ revenue: string; qty: string; orders: string }>(sql`
      select coalesce(sum(o.grand_total), 0) as revenue,
             coalesce(sum((select coalesce(sum(l.qty), 0) from sales_order_lines l
                           where l.order_id = o.id and not l.is_gift)), 0) as qty,
             count(*) as orders
      from sales_orders o
      where o.created_by = ${user.id}::uuid and o.status = 'completed'
        and o.business_date = ${today}::date`),
    getSummary(db, user.id, month, now),
    listStock(db, outlet.id, { filter: 'low' }),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(stockRequests)
      .where(and(eq(stockRequests.requestedBy, user.id), eq(stockRequests.status, 'pending'))),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(stockRequests)
      .where(
        and(
          eq(stockRequests.requestedBy, user.id),
          eq(stockRequests.status, 'approved'),
          eq(stockRequests.type, 'restock'),
        ),
      ),
    unreadCount(db, user.id),
  ]);

  const row = todayRows[0];
  return {
    today: {
      date: today,
      revenue: Number(row?.revenue ?? 0),
      qty: Number(row?.qty ?? 0),
      orders: Number(row?.orders ?? 0),
    },
    outletName: outlet.name,
    target,
    lowStock: [...stock.items]
      .sort((a, b) => a.onHand - b.onHand || (a.skuCode < b.skuCode ? -1 : 1))
      .slice(0, LOW_STOCK_SHOWN)
      .map((i) => ({ productId: i.productId, skuCode: i.skuCode, name: i.name, onHand: i.onHand })),
    lowStockThreshold: stock.lowStockThreshold,
    pendingRequests: Number(pending[0]?.n ?? 0),
    toReceive: Number(toReceive[0]?.n ?? 0),
    unreadNotifications: unread,
  };
}
