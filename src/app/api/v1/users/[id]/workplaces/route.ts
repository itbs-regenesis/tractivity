import { idParams, workplacesBody, workplacesDto } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { getWorkplaces, setWorkplaces } from '@/server/services/workplaces';

export const GET = route(
  {
    method: 'GET',
    path: '/users/{id}/workplaces',
    access: STAFF,
    tag: 'Users',
    summary: 'The stores a DA may open a work day at (any regions), and where that list comes from',
    params: idParams,
    response: workplacesDto,
  },
  async ({ db, user, params }) => ({ data: await getWorkplaces(db, user, params.id) }),
);

export const PUT = route(
  {
    method: 'PUT',
    path: '/users/{id}/workplaces',
    access: STAFF,
    tag: 'Users',
    summary:
      'Replace the stores a DA may work at (Manager, Superadmin, or the SPV for DA accounts); audited',
    params: idParams,
    body: workplacesBody,
    response: workplacesDto,
  },
  async ({ db, user, params, body, context }) => ({
    data: await setWorkplaces(db, context, user, params.id, body.outletIds),
  }),
);
