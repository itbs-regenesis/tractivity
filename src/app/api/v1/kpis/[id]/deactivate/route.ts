import { idParams, okDto } from '@/lib/api-schemas';
import { deactivateBody } from '@/lib/api-schemas-kpi';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { deactivateKpi } from '@/server/services/kpi';

export const POST = route(
  {
    method: 'POST',
    path: '/kpis/{id}/deactivate',
    access: MANAGER_ONLY,
    tag: 'KPI',
    summary: 'Switch a KPI and its targets off from a date on',
    params: idParams,
    body: deactivateBody,
    response: okDto,
  },
  async ({ db, params, body, context, now }) => {
    await deactivateKpi(db, context, params.id, body, now);
    return { data: { ok: true } };
  },
);
