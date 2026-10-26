import { idParams, userDto } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { resetUserTwoFactor } from '@/server/services/users';

export const POST = route(
  {
    method: 'POST',
    path: '/users/{id}/reset-2fa',
    access: MANAGER_ONLY,
    tag: 'Users',
    summary: 'Switch two factor off for a user who lost the phone and recovery codes',
    params: idParams,
    response: userDto,
  },
  async ({ db, user, params, context, now }) => ({
    data: await resetUserTwoFactor(db, context, user, params.id, now),
  }),
);
