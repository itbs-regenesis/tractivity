import { z } from 'zod';
import { analyticsQuery, outletRankDto } from '@/lib/api-schemas-dash';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { rankOutlets } from '@/server/services/analytics';

export const GET = route(
  {
    method: 'GET',
    path: '/analytics/outlet-ranking',
    access: STAFF,
    limit: 'heavy',
    tag: 'Analytics',
    summary: 'Outlets ranked by units sold',
    query: analyticsQuery,
    response: z.object({ items: z.array(outletRankDto) }),
  },
  async ({ db, query }) => ({ data: { items: await rankOutlets(db, query) } }),
);
