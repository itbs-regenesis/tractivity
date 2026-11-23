import { idParams } from '@/lib/api-schemas';
import { revokedCountDto, revokePasskeysBody } from '@/lib/api-schemas-auth';
import { route } from '@/server/http/api';
import { SUPERADMIN_ONLY } from '@/server/http/roles';
import { revokeUserPasskeys } from '@/server/services/users';

export const POST = route(
  {
    method: 'POST',
    path: '/users/{id}/revoke-passkeys',
    access: SUPERADMIN_ONLY,
    tag: 'Users',
    summary: 'Revoke every fingerprint and face sign in of a user (a lost phone). Superadmin only',
    params: idParams,
    body: revokePasskeysBody,
    response: revokedCountDto,
  },
  async ({ db, now, params, body, context }) => ({
    data: await revokeUserPasskeys(db, context, params.id, body.reason, now),
  }),
);
