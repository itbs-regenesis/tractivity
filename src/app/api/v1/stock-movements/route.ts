import { movementBody, movementListDto, movementListQuery } from '@/lib/api-schemas-ops';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { createMovement, listMovements } from '@/server/services/ops';

export const GET = route(
  {
    method: 'GET',
    path: '/stock-movements',
    access: STAFF,
    tag: 'Store stock',
    summary: 'Recorded deliveries and transfers of stock, newest first',
    query: movementListQuery,
    response: movementListDto,
  },
  async ({ db, query }) => ({
    data: await listMovements(db, { outletId: query.outletId, limit: query.limit }),
  }),
);

export const POST = route(
  {
    method: 'POST',
    path: '/stock-movements',
    access: STAFF,
    tag: 'Store stock',
    summary:
      'Record goods that came into a store (delivery) or units moved between two stores (transfer); idempotent on clientUuid',
    body: movementBody,
    response: movementListDto,
    successStatus: 201,
  },
  async ({ db, user, body, context, now }) => ({
    data: await createMovement(db, context, user, body, now),
  }),
);
