import { recoveryCodesDto, totpCodeBody } from '@/lib/api-schemas';
import { confirmTotpSetup } from '@/server/auth/two-factor';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';

export const POST = route(
  {
    method: 'POST',
    path: '/auth/2fa/confirm',
    access: STAFF,
    allowSetup: true,
    tag: 'Auth',
    summary: 'Confirm the first code: switches two factor on and returns recovery codes once',
    body: totpCodeBody,
    response: recoveryCodesDto,
  },
  async ({ db, user, body, context, now }) => ({
    data: await confirmTotpSetup(db, context, { userId: user.id, code: body.code, now }),
  }),
);
