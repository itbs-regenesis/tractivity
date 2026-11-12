import { visitPlanDto, visitPlanQuery } from '@/lib/api-schemas-ops';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { getVisitPlan } from '@/server/services/ops';

export const GET = route(
  {
    method: 'GET',
    path: '/visit-plan',
    access: STAFF,
    limit: 'heavy',
    tag: 'Store stock',
    summary:
      'Every store with its last shelf count and scorecard, and the alerts that need a visit',
    query: visitPlanQuery,
    response: visitPlanDto,
  },
  async ({ db, query, now }) => ({
    data: await getVisitPlan(db, now, { regionId: query.regionId }),
  }),
);
