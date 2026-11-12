import { idParams } from '@/lib/api-schemas';
import { productStockDto, productStockQuery } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { getProductStock } from '@/server/services/store-stock';

export const GET = route(
  {
    method: 'GET',
    path: '/store-stock/products/{id}',
    access: STAFF,
    limit: 'heavy',
    tag: 'Store stock',
    summary: 'One product across the stores: where it is out and where there is plenty',
    params: idParams,
    query: productStockQuery,
    response: productStockDto,
  },
  async ({ db, params, query, now }) => ({
    data: await getProductStock(db, now, params.id, { regionId: query.regionId }),
  }),
);
