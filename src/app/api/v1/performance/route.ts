import { performanceDto } from '@/lib/api-schemas-kpi';
import { route } from '@/server/http/api';
import { BA_ONLY } from '@/server/http/roles';
import { performanceFor } from '@/server/services/kpi';

export const GET = route(
  {
    method: 'GET',
    path: '/performance',
    access: BA_ONLY,
    tag: 'Work day',
    summary: 'Own KPI progress for today, this week, this month and special ranges',
    response: performanceDto,
  },
  async ({ db, user, now }) => ({ data: await performanceFor(db, user.id, now) }),
);
