import { okDto } from '@/lib/api-schemas';
import { route } from '@/server/http/api';

/**
 * The page tells the server that the person is still here (a tap, a key, a scroll). The call itself
 * is the activity: the route wrapper moves the session forward for any request that is not a read
 * and not marked as background, so this handler has nothing to do (R3.4).
 */
export const POST = route(
  {
    method: 'POST',
    path: '/auth/activity',
    access: 'any',
    allowSetup: true,
    tag: 'Auth',
    summary: 'The person is still active (keeps the session from timing out)',
    response: okDto,
  },
  async () => ({ data: { ok: true as const } }),
);
