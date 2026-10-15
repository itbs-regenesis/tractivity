import { analyticsQuery, overviewDto } from '@/lib/api-schemas-analytics';
import { route } from '@/server/http/api';
import { filterFrom, overview } from '@/server/services/analytics';

export const GET = route(
  {
    method: 'GET',
    path: '/analytics/overview',
    access: 'spv',
    tag: 'Analytics',
    summary: 'KPIs with the previous equal period, daily trend, top and bottom SKUs, leaderboard',
    query: analyticsQuery,
    response: overviewDto,
  },
  async ({ db, now, query }) => ({ data: await overview(db, filterFrom(query, now)) }),
);
