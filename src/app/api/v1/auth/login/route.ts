import { loginBody, meDto } from '@/lib/api-schemas';
import { login } from '@/server/auth/login';
import { sessionCookie } from '@/server/auth/sessions';
import { deviceCookie, readDeviceToken } from '@/server/auth/trusted-devices';
import { route } from '@/server/http/api';

export const POST = route(
  {
    method: 'POST',
    path: '/auth/login',
    access: 'public',
    tag: 'Auth',
    summary: 'Sign in with username or email and password (plus a code for Manager and SPV)',
    body: loginBody,
    response: meDto,
  },
  async ({ db, now, body, request, context, secure }) => {
    const result = await login(
      db,
      {
        username: body.username,
        password: body.password,
        code: body.code,
        rememberDevice: body.rememberDevice,
        deviceToken: readDeviceToken(request.headers.get('cookie')),
        ip: context.ip,
        userAgent: request.headers.get('user-agent'),
        now,
      },
      { requestId: context.requestId, ip: context.ip },
    );
    const cookies = [sessionCookie(result.token, secure)];
    if (result.trustedDevice) {
      cookies.push(deviceCookie(result.trustedDevice.token, result.trustedDevice.days, secure));
    }
    return { data: result.user, cookies };
  },
);
