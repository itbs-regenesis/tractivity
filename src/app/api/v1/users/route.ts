import { createUserBody, credentialDto, page, userDto, userListQuery } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { createUser, listUsers } from '@/server/services/users';

export const GET = route(
  {
    method: 'GET',
    path: '/users',
    access: STAFF,
    tag: 'Users',
    summary: 'List accounts (an SPV sees DA accounts only)',
    query: userListQuery,
    response: page(userDto),
  },
  async ({ db, user, query }) => ({ data: await listUsers(db, user, query) }),
);

export const POST = route(
  {
    method: 'POST',
    path: '/users',
    access: STAFF,
    tag: 'Users',
    summary:
      'Create an account (an SPV can create DA accounts only). The temporary password is returned once',
    body: createUserBody,
    response: credentialDto,
    successStatus: 201,
  },
  async ({ db, user, body, context }) => ({ data: await createUser(db, context, user, body) }),
);
