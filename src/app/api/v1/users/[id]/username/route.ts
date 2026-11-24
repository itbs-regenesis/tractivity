import { changeUsernameBody, idParams, userDto } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { SUPERADMIN_ONLY } from '@/server/http/roles';
import { changeUsername } from '@/server/services/users';

export const POST = route(
  {
    method: 'POST',
    path: '/users/{id}/username',
    access: SUPERADMIN_ONLY,
    tag: 'Users',
    summary:
      'Change the sign in name of any account with a required reason; the account keeps its id, history and passkeys, and every session of it ends (Superadmin)',
    params: idParams,
    body: changeUsernameBody,
    response: userDto,
  },
  async ({ db, user, params, body, context, now }) => ({
    data: await changeUsername(db, context, user, params.id, body, now),
  }),
);
