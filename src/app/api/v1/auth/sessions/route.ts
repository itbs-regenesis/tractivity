import { page, sessionDto } from '@/lib/api-schemas';
import { listActiveSessions } from '@/server/auth/sessions';
import { route } from '@/server/http/api';

export const GET = route(
  {
    method: 'GET',
    path: '/auth/sessions',
    access: 'user',
    tag: 'Auth',
    summary: 'Own signed in devices',
    response: page(sessionDto),
  },
  async ({ db, now, user, sessionId }) => {
    const devices = await listActiveSessions(db, user.id, now);
    return {
      data: {
        items: devices.map((d) => ({
          id: d.id,
          userAgent: d.userAgent,
          ip: d.ip,
          createdAt: d.createdAt.toISOString(),
          lastSeenAt: d.lastSeenAt.toISOString(),
          current: d.id === sessionId,
        })),
        nextCursor: null,
      },
    };
  },
);
