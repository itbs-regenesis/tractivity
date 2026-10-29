import { z } from 'zod';
import { trendPointDto, trendQuery } from '@/lib/api-schemas-dash';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { trend } from '@/server/services/analytics';

export const GET = route(
  {
    method: 'GET',
    path: '/analytics/trend',
    access: STAFF,
    limit: 'heavy',
    tag: 'Analytics',
    summary: 'Quantity sold over time by day, week or month',
    query: trendQuery,
    response: z.object({ items: z.array(trendPointDto) }),
  },
  async ({ db, query }) => ({ data: { items: await trend(db, query) } }),
);
