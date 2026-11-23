import {
  trafficBody,
  trafficListDto,
  trafficListQuery,
  trafficTodayDto,
} from '@/lib/api-schemas-field';
import { route } from '@/server/http/api';
import { BA_ONLY, STAFF } from '@/server/http/roles';
import { listTraffic, saveTraffic } from '@/server/services/field';

export const GET = route(
  {
    method: 'GET',
    path: '/traffic',
    access: STAFF,
    limit: 'heavy',
    tag: 'Data Traffic',
    summary:
      'Data Traffic per work day (newest figures, Uriage purchases from the DA sales log) and the funnel over the period',
    query: trafficListQuery,
    response: trafficListDto,
  },
  async ({ db, query }) => ({ data: await listTraffic(db, query) }),
);

export const POST = route(
  {
    method: 'POST',
    path: '/traffic',
    access: BA_ONLY,
    tag: 'Data Traffic',
    summary:
      'The DA saves the Data Traffic figures of their work day as a new revision (idempotent on clientUuid)',
    body: trafficBody,
    response: trafficTodayDto,
    successStatus: 201,
  },
  async ({ db, user, body, context, now }) => ({
    data: await saveTraffic(db, context, user, body, now),
  }),
);
