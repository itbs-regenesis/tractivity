import { idParams, outletDto, updateOutletBody } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { updateOutlet } from '@/server/services/org';

export const PATCH = route(
  {
    method: 'PATCH',
    path: '/outlets/{id}',
    access: MANAGER_ONLY,
    tag: 'Master data',
    summary: 'Edit or deactivate an outlet',
    params: idParams,
    body: updateOutletBody,
    response: outletDto,
  },
  async ({ db, params, body, context }) => ({
    data: await updateOutlet(db, context, params.id, body),
  }),
);
