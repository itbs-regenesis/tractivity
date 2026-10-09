import { changePasswordBody, okDto } from '@/lib/api-schemas';
import { changePassword } from '@/server/auth/account';
import { route } from '@/server/http/api';

export const POST = route(
  {
    method: 'POST',
    path: '/auth/change-password',
    access: 'user',
    allowPasswordChange: true,
    tag: 'Auth',
    summary: 'Change own password (other devices are signed out)',
    body: changePasswordBody,
    response: okDto,
  },
  async ({ db, now, body, sessionId, context }) => {
    await changePassword(db, context, {
      sessionId,
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
      now,
    });
    return { data: { ok: true } };
  },
);
