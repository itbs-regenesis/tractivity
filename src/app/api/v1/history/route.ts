import { historyDto, historyQuery } from '@/lib/api-schemas-work';
import { route } from '@/server/http/api';
import { BA_ONLY } from '@/server/http/roles';
import { listHistory } from '@/server/services/shifts';

export const GET = route(
  {
    method: 'GET',
    path: '/history',
    access: BA_ONLY,
    tag: 'Work day',
    summary: 'Own work days, newest first, with totals (read only)',
    query: historyQuery,
    response: historyDto,
  },
  async ({ db, user, query }) => ({ data: await listHistory(db, user.id, query) }),
);
