import { idParams } from '@/lib/api-schemas';
import { kpiDto, kpiPatchBody } from '@/lib/api-schemas-kpi';
import { route } from '@/server/http/api';
import { MANAGER_ONLY, STAFF } from '@/server/http/roles';
import { getKpi, patchKpi } from '@/server/services/kpi';

export const GET = route(
  {
    method: 'GET',
    path: '/kpis/{id}',
    access: STAFF,
    tag: 'KPI',
    summary: 'One KPI by its series id',
    params: idParams,
    response: kpiDto,
  },
  async ({ db, params, now }) => ({ data: await getKpi(db, params.id, now) }),
);

export const PATCH = route(
  {
    method: 'PATCH',
    path: '/kpis/{id}',
    access: MANAGER_ONLY,
    tag: 'KPI',
    summary: 'Change a KPI from a date on (a new version; earlier periods keep their result)',
    params: idParams,
    body: kpiPatchBody,
    response: kpiDto,
  },
  async ({ db, params, body, context, now }) => ({
    data: await patchKpi(db, context, params.id, body, now),
  }),
);
