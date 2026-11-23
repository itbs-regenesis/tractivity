import { webauthnJson } from '@/lib/api-schemas-auth';
import { assertPasskeyOrigin, registrationOptions } from '@/server/auth/passkeys';
import { route } from '@/server/http/api';

export const POST = route(
  {
    method: 'POST',
    path: '/auth/passkeys/register/options',
    access: 'any',
    tag: 'Auth',
    summary: 'Start registering this device for fingerprint or face sign in',
    response: webauthnJson,
  },
  async ({ db, now, user, request }) => {
    assertPasskeyOrigin(request.headers.get('origin'));
    return { data: await registrationOptions(db, user, now) };
  },
);
