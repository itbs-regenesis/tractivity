import { idParams } from '@/lib/api-schemas';
import { receiveBody, requestDto } from '@/lib/api-schemas-requests';
import { route } from '@/server/http/api';
import { receiveRestock } from '@/server/services/requests';

export const POST = route(
  {
    method: 'POST',
    path: '/requests/{id}/receive',
    access: 'sales',
    tag: 'Requests',
    summary: 'Terima barang: the BA confirms the quantities that arrived for an approved restock',
    params: idParams,
    body: receiveBody,
    response: requestDto,
  },
  async ({ db, user, params, body, context, now }) => ({
    data: await receiveRestock(db, context, user, params.id, body, now),
  }),
);
