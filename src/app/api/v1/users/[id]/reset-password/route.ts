import { credentialDto, idParams } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { resetPassword } from '@/server/services/users';

export const POST = route(
  {
    method: 'POST',
    path: '/users/{id}/reset-password',
    access: STAFF,
    tag: 'Users',
    summary: 'Set a new temporary password (an SPV can do this for BA accounts only)',
    params: idParams,
    response: credentialDto,
  },
  async ({ db, user, params, context, now }) => ({
    data: await resetPassword(db, context, user, params.id, now),
  }),
);
