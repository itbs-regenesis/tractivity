import { okDto } from '@/lib/api-schemas';
import { logout } from '@/server/auth/account';
import { clearedSessionCookie } from '@/server/auth/sessions';
import { route } from '@/server/http/api';

export const POST = route(
  {
    method: 'POST',
    path: '/auth/logout',
    access: 'user',
    allowPasswordChange: true,
    tag: 'Auth',
    summary: 'Sign out this device',
    response: okDto,
  },
  async ({ db, now, sessionId, context, secure }) => {
    await logout(db, context, sessionId, now);
    return { data: { ok: true }, cookies: [clearedSessionCookie(secure)] };
  },
);
