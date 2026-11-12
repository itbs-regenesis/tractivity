import { scorecardTrendDto, scorecardTrendQuery } from '@/lib/api-schemas-ops';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { scorecardTrend } from '@/server/services/ops';

export const GET = route(
  {
    method: 'GET',
    path: '/scorecards/trend',
    access: STAFF,
    tag: 'Scorecards',
    summary: 'Average scorecard score per month, for all stores, a region or one store',
    query: scorecardTrendQuery,
    response: scorecardTrendDto,
  },
  async ({ db, query, now }) => ({
    data: await scorecardTrend(db, now, {
      regionId: query.regionId,
      outletId: query.outletId,
      months: query.months,
    }),
  }),
);
