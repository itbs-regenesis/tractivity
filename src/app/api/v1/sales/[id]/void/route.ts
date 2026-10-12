import { idParams } from '@/lib/api-schemas';
import { saleDto, voidBody } from '@/lib/api-schemas-sales';
import { route } from '@/server/http/api';
import { voidSale } from '@/server/services/sales';

export const POST = route(
  {
    method: 'POST',
    path: '/sales/{id}/void',
    access: 'user',
    tag: 'Sales',
    summary: 'Void a sale: a BA within the window on the same day, a supervisor any time',
    params: idParams,
    body: voidBody,
    response: saleDto,
  },
  async ({ db, now, user, params, body, context }) => ({
    data: await voidSale(db, context, user, params.id, body.reason, now),
  }),
);
