import { webauthnJson } from '@/lib/api-schemas-auth';
import { assertPasskeyOrigin, authenticationOptions } from '@/server/auth/passkeys';
import { route } from '@/server/http/api';

export const POST = route(
  {
    method: 'POST',
    path: '/auth/passkeys/login/options',
    access: 'public',
    tag: 'Auth',
    summary: 'Start signing in with a fingerprint or face',
    response: webauthnJson,
  },
  async ({ db, now, request }) => {
    assertPasskeyOrigin(request.headers.get('origin'));
    return { data: await authenticationOptions(db, now) };
  },
);
