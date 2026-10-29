import { z } from 'zod';
import { analyticsQuery, monthlyAverageDto } from '@/lib/api-schemas-dash';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { monthlyAverage } from '@/server/services/analytics';

export const GET = route(
  {
    method: 'GET',
    path: '/analytics/monthly-average',
    access: STAFF,
    limit: 'heavy',
    tag: 'Analytics',
    summary: 'Units per active work day, month by month',
    query: analyticsQuery,
    response: z.object({ items: z.array(monthlyAverageDto) }),
  },
  async ({ db, query }) => ({ data: { items: await monthlyAverage(db, query) } }),
);
