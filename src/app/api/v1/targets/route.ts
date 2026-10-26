import { targetBulkBody, targetBulkResultDto } from '@/lib/api-schemas-kpi';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { createTargets } from '@/server/services/kpi';

export const POST = route(
  {
    method: 'POST',
    path: '/targets',
    access: MANAGER_ONLY,
    tag: 'KPI',
    summary: 'Create the same target for many BAs and/or outlets at once (bulk action)',
    body: targetBulkBody,
    response: targetBulkResultDto,
    successStatus: 201,
  },
  async ({ db, body, context, now }) => ({ data: await createTargets(db, context, body, now) }),
);
