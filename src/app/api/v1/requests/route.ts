import { AppError } from '@/domain/errors';
import { page } from '@/lib/api-schemas';
import {
  createRequestBody,
  requestDto,
  requestSummaryDto,
  requestsQuery,
} from '@/lib/api-schemas-requests';
import { route } from '@/server/http/api';
import { createRequest, listRequests } from '@/server/services/requests';

export const GET = route(
  {
    method: 'GET',
    path: '/requests',
    access: 'user',
    tag: 'Requests',
    summary: 'Requests, newest first: a BA sees their own, a supervisor sees all with filters',
    query: requestsQuery,
    response: page(requestSummaryDto),
  },
  async ({ db, user, query }) => ({ data: await listRequests(db, user, query) }),
);

export const POST = route(
  {
    method: 'POST',
    path: '/requests',
    access: 'sales',
    tag: 'Requests',
    summary: 'File a restock, adjustment, void or return request for a supervisor to decide',
    body: createRequestBody,
    response: requestDto,
    successStatus: 201,
  },
  async ({ db, user, body, context, now }) => {
    if (user.role !== 'sales') throw new AppError('FORBIDDEN');
    return { data: await createRequest(db, context, user, body, now) };
  },
);
