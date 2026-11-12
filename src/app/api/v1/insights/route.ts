import { insightsDto, insightsQuery } from '@/lib/api-schemas-ops';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { getInsights } from '@/server/services/insights';

export const GET = route(
  {
    method: 'GET',
    path: '/insights',
    access: STAFF,
    limit: 'heavy',
    tag: 'Dashboard',
    summary: 'Scorecard trend, competitor activity, traffic funnel and visit health',
    query: insightsQuery,
    response: insightsDto,
  },
  async ({ db, query, now }) => ({
    data: await getInsights(db, now, { regionId: query.regionId, months: query.months }),
  }),
);
