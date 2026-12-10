import { daAnalyticsDto, daAnalyticsQuery } from '@/lib/api-schemas-analytics';
import { route } from '@/server/http/api';
import { BA_ONLY } from '@/server/http/roles';
import { daAnalytics } from '@/server/services/da-analytics';

export const GET = route(
  {
    method: 'GET',
    path: '/performance/analytics',
    access: BA_ONLY,
    tag: 'KPI',
    summary: "The signed in DA's own sales analysis over a period",
    query: daAnalyticsQuery,
    response: daAnalyticsDto,
  },
  // always the person signed in: a DA never names another one
  async ({ db, user, query }) => ({ data: await daAnalytics(db, user.id, query.from, query.to) }),
);
