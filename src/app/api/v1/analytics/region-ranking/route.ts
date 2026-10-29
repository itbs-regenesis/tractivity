import { z } from 'zod';
import { analyticsQuery, regionRankDto } from '@/lib/api-schemas-dash';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { rankRegions } from '@/server/services/analytics';

export const GET = route(
  {
    method: 'GET',
    path: '/analytics/region-ranking',
    access: STAFF,
    limit: 'heavy',
    tag: 'Analytics',
    summary: 'Regions ranked by units sold',
    query: analyticsQuery,
    response: z.object({ items: z.array(regionRankDto) }),
  },
  async ({ db, query }) => ({ data: { items: await rankRegions(db, query) } }),
);
