import { trafficTodayDto } from '@/lib/api-schemas-field';
import { route } from '@/server/http/api';
import { BA_ONLY } from '@/server/http/roles';
import { trafficToday } from '@/server/services/field';

export const GET = route(
  {
    method: 'GET',
    path: '/traffic/today',
    access: BA_ONLY,
    tag: 'Data Traffic',
    summary: 'The BA own Data Traffic of today with the Uriage purchases of their sales log',
    response: trafficTodayDto,
  },
  async ({ db, user, now }) => ({ data: await trafficToday(db, user, now) }),
);
