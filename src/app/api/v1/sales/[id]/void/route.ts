import { idParams } from '@/lib/api-schemas';
import { saleDto, voidSaleBody } from '@/lib/api-schemas-work';
import { route } from '@/server/http/api';
import { BA_OR_MANAGER } from '@/server/http/roles';
import { voidSale } from '@/server/services/sales';

export const POST = route(
  {
    method: 'POST',
    path: '/sales/{id}/void',
    access: BA_OR_MANAGER,
    tag: 'Sales',
    summary:
      'Void a sale: a BA their own on the same day (no reason needed in the cancel window), a Manager any sale with a reason',
    params: idParams,
    body: voidSaleBody,
    response: saleDto,
  },
  async ({ db, user, params, body, context, now }) => ({
    data: await voidSale(db, context, user, params.id, body.reason, now),
  }),
);
