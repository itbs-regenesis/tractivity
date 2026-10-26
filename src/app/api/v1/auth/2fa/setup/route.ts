import { totpSetupDto } from '@/lib/api-schemas';
import { beginTotpSetup } from '@/server/auth/two-factor';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';

export const POST = route(
  {
    method: 'POST',
    path: '/auth/2fa/setup',
    access: STAFF,
    allowSetup: true,
    tag: 'Auth',
    summary: 'Start two factor enrolment: returns the secret and QR code',
    response: totpSetupDto,
  },
  async ({ db, user, context }) => ({ data: await beginTotpSetup(db, context, user.id) }),
);
