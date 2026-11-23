import { idParams, updateUserBody, userDto } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { getUser, updateUser } from '@/server/services/users';

export const GET = route(
  {
    method: 'GET',
    path: '/users/{id}',
    access: STAFF,
    tag: 'Users',
    summary: 'One account',
    params: idParams,
    response: userDto,
  },
  async ({ db, user, params }) => ({ data: await getUser(db, user, params.id) }),
);

export const PATCH = route(
  {
    method: 'PATCH',
    path: '/users/{id}',
    access: STAFF,
    tag: 'Users',
    summary: 'Edit an account (an SPV can edit DA accounts only and never change a role)',
    params: idParams,
    body: updateUserBody,
    response: userDto,
  },
  async ({ db, user, params, body, context, now }) => ({
    data: await updateUser(db, context, user, params.id, body, now),
  }),
);
