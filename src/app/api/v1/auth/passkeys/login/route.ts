import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import { meDto } from '@/lib/api-schemas';
import { passkeyLoginBody } from '@/lib/api-schemas-auth';
import { assertPasskeyOrigin, loginWithPasskey } from '@/server/auth/passkeys';
import { sessionCookie } from '@/server/auth/sessions';
import { route } from '@/server/http/api';

export const POST = route(
  {
    method: 'POST',
    path: '/auth/passkeys/login',
    access: 'public',
    tag: 'Auth',
    summary: 'Finish signing in with a fingerprint or face',
    body: passkeyLoginBody,
    response: meDto,
  },
  async ({ db, now, body, request, context, secure }) => {
    assertPasskeyOrigin(request.headers.get('origin'));
    const result = await loginWithPasskey(
      db,
      { requestId: context.requestId, ip: context.ip },
      {
        response: body.response as unknown as AuthenticationResponseJSON,
        ip: context.ip,
        userAgent: request.headers.get('user-agent'),
        now,
      },
    );
    return { data: result.user, cookies: [sessionCookie(result.token, secure)] };
  },
);
