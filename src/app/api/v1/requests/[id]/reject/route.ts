import { idParams } from '@/lib/api-schemas';
import { rejectBody, requestDto } from '@/lib/api-schemas-requests';
import { route } from '@/server/http/api';
import { rejectRequest } from '@/server/services/requests';

export const POST = route(
  {
    method: 'POST',
    path: '/requests/{id}/reject',
    access: 'spv',
    tag: 'Requests',
    summary: 'Reject a pending request with a reason',
    params: idParams,
    body: rejectBody,
    response: requestDto,
  },
  async ({ db, user, params, body, context, now }) => ({
    data: await rejectRequest(db, context, user, params.id, body.reason, now),
  }),
);
