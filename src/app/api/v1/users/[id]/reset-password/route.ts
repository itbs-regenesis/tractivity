import { credentialDto, idParams } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { resetPassword } from '@/server/services/users';

export const POST = route(
  {
    method: 'POST',
    path: '/users/{id}/reset-password',
    access: 'spv',
    tag: 'Users',
    summary: 'Set a new temporary password (returned once) and sign the user out everywhere',
    params: idParams,
    response: credentialDto,
  },
  async ({ db, now, params, context }) => ({
    data: await resetPassword(db, context, params.id, now),
  }),
);
