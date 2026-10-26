import { idParams } from '@/lib/api-schemas';
import { targetDto, targetPatchBody } from '@/lib/api-schemas-kpi';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { patchTarget } from '@/server/services/kpi';

export const PATCH = route(
  {
    method: 'PATCH',
    path: '/targets/{id}',
    access: MANAGER_ONLY,
    tag: 'KPI',
    summary: 'Change a target from a date on (a new version; earlier periods keep their result)',
    params: idParams,
    body: targetPatchBody,
    response: targetDto,
  },
  async ({ db, params, body, context, now }) => ({
    data: await patchTarget(db, context, params.id, body, now),
  }),
);
