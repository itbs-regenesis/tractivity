import { loginActivityDto, loginActivityQuery } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { SUPERADMIN_ONLY } from '@/server/http/roles';
import { listLoginActivity } from '@/server/services/system';

export const GET = route(
  {
    method: 'GET',
    path: '/system/login-activity',
    access: SUPERADMIN_ONLY,
    tag: 'System',
    summary: 'Recent sign in attempts with username, address and result (Superadmin)',
    query: loginActivityQuery,
    response: loginActivityDto,
  },
  async ({ db, query }) => ({
    data: await listLoginActivity(db, {
      failedOnly: query.failedOnly === 'true',
      limit: query.limit,
    }),
  }),
);
