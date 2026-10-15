import { analyticsQuery, promoPerformanceDto } from '@/lib/api-schemas-analytics';
import { route } from '@/server/http/api';
import { filterFrom, promoPerformance } from '@/server/services/analytics';

export const GET = route(
  {
    method: 'GET',
    path: '/analytics/promotions',
    access: 'spv',
    tag: 'Analytics',
    summary: 'Promotion performance: uses, discount given, revenue, promoted units versus before',
    query: analyticsQuery,
    response: promoPerformanceDto,
  },
  async ({ db, now, query }) => ({ data: await promoPerformance(db, filterFrom(query, now)) }),
);
