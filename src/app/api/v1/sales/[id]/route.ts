import { idParams } from '@/lib/api-schemas';
import { saleDto } from '@/lib/api-schemas-sales';
import { route } from '@/server/http/api';
import { getSale } from '@/server/services/sales';

export const GET = route(
  {
    method: 'GET',
    path: '/sales/{id}',
    access: 'user',
    tag: 'Sales',
    summary: 'One sale with its lines and promotions (a BA sees only their own)',
    params: idParams,
    response: saleDto,
  },
  async ({ db, now, user, params }) => ({ data: await getSale(db, user, params.id, now) }),
);
