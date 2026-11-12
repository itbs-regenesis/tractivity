import { z } from 'zod';
import { route } from '@/server/http/api';
import { SUPERADMIN_ONLY } from '@/server/http/roles';
import { clearLockout } from '@/server/services/system';

const params = z.object({ username: z.string().trim().min(1).max(120) });

export const DELETE = route(
  {
    method: 'DELETE',
    path: '/system/lockouts/{username}',
    access: SUPERADMIN_ONLY,
    tag: 'System',
    summary: 'Lift the sign in lock of one username by forgetting its recent failures (Superadmin)',
    params,
    response: z.object({ forgotten: z.number().int() }),
  },
  async ({ db, params: p, context, now }) => ({
    data: { forgotten: await clearLockout(db, context, p.username, now) },
  }),
);
