import { lastCountsDto, lastCountsQuery } from '@/lib/api-schemas-field';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { lastStockCounts } from '@/server/services/field';

export const GET = route(
  {
    method: 'GET',
    path: '/stock-visits/last',
    access: STAFF,
    tag: 'Stock visits',
    summary:
      'The newest stock visit of a shop and its counts, as a starting point for the next one',
    query: lastCountsQuery,
    response: lastCountsDto,
  },
  async ({ db, query }) => ({ data: await lastStockCounts(db, query.outletId) }),
);
