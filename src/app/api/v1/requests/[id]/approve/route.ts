import { idParams } from '@/lib/api-schemas';
import { approveBody, requestDto } from '@/lib/api-schemas-requests';
import { route } from '@/server/http/api';
import { approveRequest } from '@/server/services/requests';

export const POST = route(
  {
    method: 'POST',
    path: '/requests/{id}/approve',
    access: 'spv',
    tag: 'Requests',
    summary: 'Approve a pending request, optionally editing quantities',
    params: idParams,
    body: approveBody,
    response: requestDto,
  },
  async ({ db, user, params, body, context, now }) => ({
    data: await approveRequest(db, context, user, params.id, body, now),
  }),
);
