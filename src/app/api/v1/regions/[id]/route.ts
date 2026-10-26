import { idParams, regionBody, regionDto } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { updateRegion } from '@/server/services/org';

export const PATCH = route(
  {
    method: 'PATCH',
    path: '/regions/{id}',
    access: MANAGER_ONLY,
    tag: 'Master data',
    summary: 'Rename or deactivate a region',
    params: idParams,
    body: regionBody.partial(),
    response: regionDto,
  },
  async ({ db, params, body, context }) => ({
    data: await updateRegion(db, context, params.id, body),
  }),
);
