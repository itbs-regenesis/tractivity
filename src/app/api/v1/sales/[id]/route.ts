import { idParams } from '@/lib/api-schemas';
import { saleDto } from '@/lib/api-schemas-work';
import { route } from '@/server/http/api';
import { ANY_ROLE } from '@/server/http/roles';
import { getSale } from '@/server/services/sales';

export const GET = route(
  {
    method: 'GET',
    path: '/sales/{id}',
    access: ANY_ROLE,
    tag: 'Sales',
    summary: 'One sale (a DA sees only their own)',
    params: idParams,
    response: saleDto,
  },
  async ({ db, user, params }) => ({ data: await getSale(db, user, params.id) }),
);
