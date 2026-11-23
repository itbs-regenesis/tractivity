import { z } from 'zod';
import {
  nonWorkingBody,
  nonWorkingDto,
  nonWorkingListQuery,
  nonWorkingResultDto,
} from '@/lib/api-schemas-kpi';
import { route } from '@/server/http/api';
import { MANAGER_ONLY, STAFF } from '@/server/http/roles';
import { listNonWorking, markNonWorking } from '@/server/services/kpi';

export const GET = route(
  {
    method: 'GET',
    path: '/non-working',
    access: STAFF,
    tag: 'KPI',
    summary: 'Days DA are not expected to work',
    query: nonWorkingListQuery,
    response: z.object({ items: z.array(nonWorkingDto) }),
  },
  async ({ db, query }) => ({ data: { items: await listNonWorking(db, query) } }),
);

export const POST = route(
  {
    method: 'POST',
    path: '/non-working',
    access: MANAGER_ONLY,
    tag: 'KPI',
    summary:
      'Mark days off (holiday, leave) for several DA, or for every active DA with allDa; a start before today needs a real reason',
    body: nonWorkingBody,
    response: nonWorkingResultDto,
    successStatus: 201,
  },
  async ({ db, body, context, now }) => ({
    data: await markNonWorking(db, context, body, { now }),
  }),
);
