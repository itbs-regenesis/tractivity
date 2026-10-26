import { recoveryCodesDto, totpCodeBody } from '@/lib/api-schemas';
import { regenerateRecoveryCodes } from '@/server/auth/two-factor';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';

export const POST = route(
  {
    method: 'POST',
    path: '/auth/2fa/recovery-codes',
    access: STAFF,
    tag: 'Auth',
    summary: 'Replace the recovery codes (needs a current authenticator code)',
    body: totpCodeBody,
    response: recoveryCodesDto,
  },
  async ({ db, user, body, context, now }) => ({
    data: await regenerateRecoveryCodes(db, context, { userId: user.id, code: body.code, now }),
  }),
);
