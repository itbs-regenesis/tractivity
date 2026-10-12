import { idParams } from '@/lib/api-schemas';
import { requestDto } from '@/lib/api-schemas-requests';
import { route } from '@/server/http/api';
import { getRequest } from '@/server/services/requests';

export const GET = route(
  {
    method: 'GET',
    path: '/requests/{id}',
    access: 'user',
    tag: 'Requests',
    summary: 'One request with its items (a BA sees only their own)',
    params: idParams,
    response: requestDto,
  },
  async ({ db, user, params }) => ({ data: await getRequest(db, user, params.id) }),
);
