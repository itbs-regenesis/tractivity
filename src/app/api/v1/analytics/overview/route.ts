import { analyticsQuery, overviewDto } from '@/lib/api-schemas-dash';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { overview } from '@/server/services/analytics';

export const GET = route(
  {
    method: 'GET',
    path: '/analytics/overview',
    access: STAFF,
    limit: 'heavy',
    tag: 'Analytics',
    summary:
      'Summary cards: units, transactions, active days, with the previous period and final or provisional months',
    query: analyticsQuery,
    response: overviewDto,
  },
  async ({ db, query }) => ({ data: await overview(db, query) }),
);
