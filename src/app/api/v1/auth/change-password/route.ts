import { changePasswordBody, okDto } from '@/lib/api-schemas';
import { changePassword } from '@/server/auth/account';
import { sessionCookie } from '@/server/auth/sessions';
import { route } from '@/server/http/api';

export const POST = route(
  {
    method: 'POST',
    path: '/auth/change-password',
    access: 'any',
    allowSetup: true,
    tag: 'Auth',
    summary: 'Change own password (every session ends and this device gets a new one)',
    body: changePasswordBody,
    response: okDto,
  },
  async ({ db, now, body, sessionId, context, request, secure }) => {
    const { token } = await changePassword(db, context, {
      sessionId,
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
      now,
      userAgent: request.headers.get('user-agent'),
      ip: context.ip,
    });
    return { data: { ok: true }, cookies: [sessionCookie(token, secure)] };
  },
);
