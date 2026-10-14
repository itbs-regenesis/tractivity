import { yearMonthOf } from '@/domain/dates';
import { monthQuery, targetSummaryDto } from '@/lib/api-schemas-targets';
import { route } from '@/server/http/api';
import { getSummary } from '@/server/services/targets';

export const GET = route(
  {
    method: 'GET',
    path: '/targets/me',
    access: 'sales',
    tag: 'Targets',
    summary: "The BA's own targets and achievement for a month (default: this month)",
    query: monthQuery,
    response: targetSummaryDto,
  },
  async ({ db, now, user, query }) => {
    const month = (query.month ?? yearMonthOf(now)) as ReturnType<typeof yearMonthOf>;
    return { data: await getSummary(db, user.id, month, now) };
  },
);
