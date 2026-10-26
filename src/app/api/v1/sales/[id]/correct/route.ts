import { idParams } from '@/lib/api-schemas';
import { correctSaleBody, saleDto } from '@/lib/api-schemas-work';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { correctSale } from '@/server/services/sales';

export const POST = route(
  {
    method: 'POST',
    path: '/sales/{id}/correct',
    access: MANAGER_ONLY,
    tag: 'Sales',
    summary: 'Correct a sale: void it and record the right one (Manager, with a reason)',
    params: idParams,
    body: correctSaleBody,
    response: saleDto,
    successStatus: 201,
  },
  async ({ db, user, params, body, context, now }) => ({
    data: await correctSale(db, context, user, params.id, body, now),
  }),
);
