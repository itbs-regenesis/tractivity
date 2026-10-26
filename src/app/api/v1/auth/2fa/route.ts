import { totpStatusDto } from '@/lib/api-schemas';
import { unusedRecoveryCodes } from '@/server/auth/two-factor';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';

export const GET = route(
  {
    method: 'GET',
    path: '/auth/2fa',
    access: STAFF,
    allowSetup: true,
    tag: 'Auth',
    summary: 'Whether two factor sign in is on, and how many recovery codes are left',
    response: totpStatusDto,
  },
  async ({ db, user }) => ({
    data: { enabled: user.totpEnabled, recoveryCodesLeft: await unusedRecoveryCodes(db, user.id) },
  }),
);
