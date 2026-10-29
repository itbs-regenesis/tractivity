import { liveDto } from '@/lib/api-schemas-dash';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { live } from '@/server/services/analytics';

export const GET = route(
  {
    method: 'GET',
    path: '/analytics/live',
    access: STAFF,
    limit: 'heavy',
    tag: 'Analytics',
    summary:
      'Today live: open work days, totals and the latest sales (the screen polls every 15 seconds)',
    response: liveDto,
  },
  async ({ db, now }) => ({ data: await live(db, now) }),
);
