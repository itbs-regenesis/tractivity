import { page, trustedDeviceDto } from '@/lib/api-schemas';
import { listTrustedDevices, readDeviceToken } from '@/server/auth/trusted-devices';
import { route } from '@/server/http/api';

export const GET = route(
  {
    method: 'GET',
    path: '/auth/trusted-devices',
    access: 'any',
    tag: 'Auth',
    summary: 'Own browsers that skip the two factor code',
    response: page(trustedDeviceDto),
  },
  async ({ db, now, user, request }) => {
    const devices = await listTrustedDevices(
      db,
      user.id,
      now,
      readDeviceToken(request.headers.get('cookie')),
    );
    return {
      data: {
        items: devices.map((d) => ({
          id: d.id,
          userAgent: d.userAgent,
          createdAt: d.createdAt.toISOString(),
          lastUsedAt: d.lastUsedAt.toISOString(),
          expiresAt: d.expiresAt.toISOString(),
          current: d.current,
        })),
        nextCursor: null,
      },
    };
  },
);
