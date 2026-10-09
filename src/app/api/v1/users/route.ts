import { createUserBody, credentialDto, page, pageQuery, userDto } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { createUser, listUsers } from '@/server/services/users';

export const GET = route(
  {
    method: 'GET',
    path: '/users',
    access: 'spv',
    tag: 'Users',
    summary: 'List staff accounts',
    query: pageQuery,
    response: page(userDto),
  },
  async ({ db, query }) => ({
    data: await listUsers(db, { q: query.q, limit: query.limit, cursor: query.cursor }),
  }),
);

export const POST = route(
  {
    method: 'POST',
    path: '/users',
    access: 'spv',
    tag: 'Users',
    summary: 'Create an account. The temporary password is returned once',
    body: createUserBody,
    response: credentialDto,
    successStatus: 201,
  },
  async ({ db, body, context }) => ({ data: await createUser(db, context, body) }),
);
