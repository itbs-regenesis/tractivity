import { AppError } from '@/domain/errors';
import { idParams, okDto } from '@/lib/api-schemas';
import { revokePasskey } from '@/server/auth/passkeys';
import { route } from '@/server/http/api';

export const DELETE = route(
  {
    method: 'DELETE',
    path: '/auth/passkeys/{id}',
    access: 'any',
    tag: 'Auth',
    summary: 'Stop signing in with a fingerprint or face on one of own devices',
    params: idParams,
    response: okDto,
  },
  async ({ db, now, user, params, context }) => {
    // only the own passkeys can be found: the id of someone else looks like "not found"
    const revoked = await revokePasskey(db, context, user.id, params.id, now);
    if (!revoked) throw new AppError('NOT_FOUND');
    return { data: { ok: true } };
  },
);
