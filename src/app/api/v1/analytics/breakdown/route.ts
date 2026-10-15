import { breakdownDto, breakdownQuery } from '@/lib/api-schemas-analytics';
import { route } from '@/server/http/api';
import { breakdown, filterFrom } from '@/server/services/analytics';

export const GET = route(
  {
    method: 'GET',
    path: '/analytics/breakdown',
    access: 'spv',
    tag: 'Analytics',
    summary: 'Sales by outlet, BA, SKU or day, with sell-through and days of cover',
    query: breakdownQuery,
    response: breakdownDto,
  },
  async ({ db, now, query }) => ({
    data: await breakdown(db, filterFrom(query, now), query.dimension),
  }),
);
