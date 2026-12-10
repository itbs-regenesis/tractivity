import { idParams } from '@/lib/api-schemas';
import { daAnalyticsDto, daAnalyticsQuery } from '@/lib/api-schemas-analytics';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { daAnalytics } from '@/server/services/da-analytics';

export const GET = route(
  {
    method: 'GET',
    path: '/analytics/da/{id}',
    access: STAFF,
    tag: 'Analytics',
    summary: 'One DA over a period: totals, days, products, stores, sales log and events',
    params: idParams,
    query: daAnalyticsQuery,
    response: daAnalyticsDto,
  },
  async ({ db, params, query }) => ({
    data: await daAnalytics(db, params.id, query.from, query.to),
  }),
);
