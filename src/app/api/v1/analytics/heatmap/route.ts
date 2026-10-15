import { analyticsQuery, heatmapDto } from '@/lib/api-schemas-analytics';
import { route } from '@/server/http/api';
import { filterFrom, heatmap } from '@/server/services/analytics';

export const GET = route(
  {
    method: 'GET',
    path: '/analytics/heatmap',
    access: 'spv',
    tag: 'Analytics',
    summary: 'Orders and net sales by weekday and hour (Asia/Jakarta)',
    query: analyticsQuery,
    response: heatmapDto,
  },
  async ({ db, now, query }) => ({ data: await heatmap(db, filterFrom(query, now)) }),
);
