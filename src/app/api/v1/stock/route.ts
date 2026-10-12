import { stockListDto, stockQuery } from '@/lib/api-schemas-sales';
import { route } from '@/server/http/api';
import { listStock, resolveOutletFor } from '@/server/services/stock';

export const GET = route(
  {
    method: 'GET',
    path: '/stock',
    access: 'user',
    tag: 'Stock',
    summary: 'Stock on hand per SKU: a BA sees their active outlet, a supervisor names the outlet',
    query: stockQuery,
    response: stockListDto,
  },
  async ({ db, now, user, query }) => {
    const outlet = await resolveOutletFor(db, user, query.outletId, now);
    return { data: await listStock(db, outlet.id, { q: query.q, filter: query.filter }) };
  },
);
