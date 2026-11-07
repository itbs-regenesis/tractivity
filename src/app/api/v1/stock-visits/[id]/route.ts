import { idParams } from '@/lib/api-schemas';
import { stockVisitDetailDto } from '@/lib/api-schemas-field';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { getStockVisit } from '@/server/services/field';

export const GET = route(
  {
    method: 'GET',
    path: '/stock-visits/{id}',
    access: STAFF,
    tag: 'Stock visits',
    summary: 'One stock visit with the count of every product, lowest first',
    params: idParams,
    response: stockVisitDetailDto,
  },
  async ({ db, params }) => ({ data: await getStockVisit(db, params.id) }),
);
