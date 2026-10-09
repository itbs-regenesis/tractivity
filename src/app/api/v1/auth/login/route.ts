import { loginBody, meDto } from '@/lib/api-schemas';
import { login } from '@/server/auth/login';
import { sessionCookie } from '@/server/auth/sessions';
import { route } from '@/server/http/api';

export const POST = route(
  {
    method: 'POST',
    path: '/auth/login',
    access: 'public',
    tag: 'Auth',
    summary: 'Sign in with username and password',
    body: loginBody,
    response: meDto,
  },
  async ({ db, now, body, request, context, secure }) => {
    const result = await login(
      db,
      {
        username: body.username,
        password: body.password,
        ip: context.ip,
        userAgent: request.headers.get('user-agent'),
        now,
      },
      { requestId: context.requestId, ip: context.ip },
    );
    return {
      data: {
        id: result.user.id,
        username: result.user.username,
        fullName: result.user.fullName,
        role: result.user.role,
        mustChangePassword: result.user.mustChangePassword,
      },
      cookies: [sessionCookie(result.token, secure)],
    };
  },
);
