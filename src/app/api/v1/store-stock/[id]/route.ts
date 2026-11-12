import { idParams } from '@/lib/api-schemas';
import { storeStockDetailDto } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { getStoreStockDetail } from '@/server/services/store-stock';

export const GET = route(
  {
    method: 'GET',
    path: '/store-stock/{id}',
    access: STAFF,
    tag: 'Store stock',
    summary: 'Estimated stock of one store for every counted product, lowest first',
    params: idParams,
    response: storeStockDetailDto,
  },
  async ({ db, params, now }) => ({ data: await getStoreStockDetail(db, now, params.id) }),
);
