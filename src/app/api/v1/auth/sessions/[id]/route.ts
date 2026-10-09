import { AppError } from '@/domain/errors';
import { idParams, okDto } from '@/lib/api-schemas';
import { writeAudit } from '@/server/audit/audit';
import { revokeSession } from '@/server/auth/sessions';
import { route } from '@/server/http/api';

export const DELETE = route(
  {
    method: 'DELETE',
    path: '/auth/sessions/{id}',
    access: 'user',
    tag: 'Auth',
    summary: 'Sign out one of own devices',
    params: idParams,
    response: okDto,
  },
  async ({ db, now, user, params, context }) => {
    // Only the user's own sessions can be revoked: another user's id looks like "not found".
    const revoked = await revokeSession(db, user.id, params.id, now);
    if (!revoked) throw new AppError('NOT_FOUND');
    await writeAudit(db, context, {
      action: 'auth.session_revoked',
      entityType: 'session',
      entityId: params.id,
    });
    return { data: { ok: true } };
  },
);
