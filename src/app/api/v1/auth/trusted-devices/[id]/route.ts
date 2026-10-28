import { AppError } from '@/domain/errors';
import { idParams, okDto } from '@/lib/api-schemas';
import { revokeTrustedDevice } from '@/server/auth/trusted-devices';
import { route } from '@/server/http/api';

export const DELETE = route(
  {
    method: 'DELETE',
    path: '/auth/trusted-devices/{id}',
    access: 'any',
    tag: 'Auth',
    summary: 'Stop trusting one of own browsers',
    params: idParams,
    response: okDto,
  },
  async ({ db, now, user, params, context }) => {
    // Only the user's own devices can be found: another user's id looks like "not found".
    const revoked = await revokeTrustedDevice(db, context, {
      userId: user.id,
      deviceId: params.id,
      now,
    });
    if (!revoked) throw new AppError('NOT_FOUND');
    return { data: { ok: true } };
  },
);
