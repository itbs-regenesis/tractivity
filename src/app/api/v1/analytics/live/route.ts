import { liveDto } from '@/lib/api-schemas-analytics';
import { route } from '@/server/http/api';
import { anomalies, feed, positions } from '@/server/services/analytics';

export const GET = route(
  {
    method: 'GET',
    path: '/analytics/live',
    access: 'spv',
    tag: 'Analytics',
    summary: 'Where each BA is, the activity feed and the anomaly flags',
    response: liveDto,
  },
  async ({ db, now }) => {
    const [where, flags, events] = await Promise.all([
      positions(db, now),
      anomalies(db, now),
      feed(db, 20),
    ]);
    return { data: { positions: where, anomalies: flags, feed: events } };
  },
);
