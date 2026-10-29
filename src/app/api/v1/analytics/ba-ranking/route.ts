import { z } from 'zod';
import { analyticsQuery, baRankDto } from '@/lib/api-schemas-dash';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { rankBas } from '@/server/services/analytics';

export const GET = route(
  {
    method: 'GET',
    path: '/analytics/ba-ranking',
    access: STAFF,
    limit: 'heavy',
    tag: 'Analytics',
    summary: 'BAs ranked by units sold',
    query: analyticsQuery,
    response: z.object({ items: z.array(baRankDto) }),
  },
  async ({ db, query }) => ({ data: { items: await rankBas(db, query) } }),
);
