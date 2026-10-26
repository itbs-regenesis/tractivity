import { idParams, okDto } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { unmarkNonWorking } from '@/server/services/kpi';

export const DELETE = route(
  {
    method: 'DELETE',
    path: '/non-working/{id}',
    access: MANAGER_ONLY,
    tag: 'KPI',
    summary: 'Remove a marked day off',
    params: idParams,
    response: okDto,
  },
  async ({ db, params, context }) => {
    await unmarkNonWorking(db, context, params.id);
    return { data: { ok: true } };
  },
);
