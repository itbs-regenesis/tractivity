import {
  stockVisitBody,
  stockVisitDto,
  stockVisitListQuery,
  stockVisitPage,
} from '@/lib/api-schemas-field';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { createStockVisit, listStockVisits } from '@/server/services/field';

export const GET = route(
  {
    method: 'GET',
    path: '/stock-visits',
    access: STAFF,
    tag: 'Stock visits',
    summary: 'Supervisor stock visits, newest first',
    query: stockVisitListQuery,
    response: stockVisitPage,
  },
  async ({ db, query }) => ({
    data: await listStockVisits(db, {
      from: query.from,
      to: query.to,
      regionId: query.regionId,
      outletId: query.outletId,
      limit: query.limit,
      cursor: query.cursor,
    }),
  }),
);

export const POST = route(
  {
    method: 'POST',
    path: '/stock-visits',
    access: STAFF,
    tag: 'Stock visits',
    summary:
      'Record the shelf stock of one shop for the products counted (idempotent on clientUuid)',
    body: stockVisitBody,
    response: stockVisitDto,
    successStatus: 201,
  },
  async ({ db, user, body, context, now }) => ({
    data: await createStockVisit(db, context, user, body, now),
  }),
);
