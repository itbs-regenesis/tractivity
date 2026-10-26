import { todayDto } from '@/lib/api-schemas-work';
import { route } from '@/server/http/api';
import { BA_ONLY } from '@/server/http/roles';
import { getToday } from '@/server/services/shifts';

export const GET = route(
  {
    method: 'GET',
    path: '/today',
    access: BA_ONLY,
    tag: 'Work day',
    summary: 'The BA work day state: region outlets, today shift, limits and the product list',
    response: todayDto,
  },
  async ({ db, user, now }) => ({ data: await getToday(db, user, now) }),
);
