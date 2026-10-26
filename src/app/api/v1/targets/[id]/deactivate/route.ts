import { idParams, okDto } from '@/lib/api-schemas';
import { deactivateBody } from '@/lib/api-schemas-kpi';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { deactivateTarget } from '@/server/services/kpi';

export const POST = route(
  {
    method: 'POST',
    path: '/targets/{id}/deactivate',
    access: MANAGER_ONLY,
    tag: 'KPI',
    summary: 'Switch a target off from a date on',
    params: idParams,
    body: deactivateBody,
    response: okDto,
  },
  async ({ db, params, body, context, now }) => {
    await deactivateTarget(db, context, params.id, body, now);
    return { data: { ok: true } };
  },
);
