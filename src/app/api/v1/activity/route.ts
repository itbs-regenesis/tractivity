import { activityListDto, activityQuery } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { listActivity } from '@/server/services/activity';

export const GET = route(
  {
    method: 'GET',
    path: '/activity',
    access: STAFF,
    limit: 'heavy',
    tag: 'Activity',
    summary:
      'What BAs and supervisors recorded lately, newest first (shifts, sales, traffic, stock, scorecards)',
    query: activityQuery,
    response: activityListDto,
  },
  async ({ db, query, now }) => ({
    data: await listActivity(db, now, {
      kind: query.kind,
      outletId: query.outletId,
      regionId: query.regionId,
      limit: query.limit,
    }),
  }),
);
