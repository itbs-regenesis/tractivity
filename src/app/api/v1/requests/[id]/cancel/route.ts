import { idParams } from '@/lib/api-schemas';
import { requestDto } from '@/lib/api-schemas-requests';
import { route } from '@/server/http/api';
import { cancelRequest } from '@/server/services/requests';

export const POST = route(
  {
    method: 'POST',
    path: '/requests/{id}/cancel',
    access: 'sales',
    tag: 'Requests',
    summary: 'The BA withdraws their own pending request',
    params: idParams,
    response: requestDto,
  },
  async ({ db, user, params, context }) => ({
    data: await cancelRequest(db, context, user, params.id),
  }),
);
