import type { RegistrationResponseJSON } from '@simplewebauthn/server';
import { passkeyDto, passkeyRegisterBody } from '@/lib/api-schemas-auth';
import { assertPasskeyOrigin, registerPasskey } from '@/server/auth/passkeys';
import { route } from '@/server/http/api';

export const POST = route(
  {
    method: 'POST',
    path: '/auth/passkeys/register',
    access: 'any',
    tag: 'Auth',
    summary: 'Finish registering this device for fingerprint or face sign in',
    body: passkeyRegisterBody,
    response: passkeyDto,
    successStatus: 201,
  },
  async ({ db, now, user, body, request, context }) => {
    assertPasskeyOrigin(request.headers.get('origin'));
    const created = await registerPasskey(db, context, user, {
      response: body.response as unknown as RegistrationResponseJSON,
      label: body.label,
      now,
    });
    return {
      data: {
        ...created,
        createdAt: created.createdAt.toISOString(),
        lastUsedAt: created.lastUsedAt ? created.lastUsedAt.toISOString() : null,
      },
    };
  },
);
