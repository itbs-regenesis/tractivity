import { storeStockListDto, storeStockQuery } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { getStoreStockList } from '@/server/services/store-stock';

export const GET = route(
  {
    method: 'GET',
    path: '/store-stock',
    access: STAFF,
    limit: 'heavy',
    tag: 'Store stock',
    summary: 'Estimated stock of every store right now: last count minus units sold since',
    query: storeStockQuery,
    response: storeStockListDto,
  },
  async ({ db, query, now }) => ({
    data: await getStoreStockList(db, now, { regionId: query.regionId, q: query.q }),
  }),
);
