import { sessionListDto } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { SUPERADMIN_ONLY } from '@/server/http/roles';
import { listAllSessions } from '@/server/services/system';

export const GET = route(
  {
    method: 'GET',
    path: '/system/sessions',
    access: SUPERADMIN_ONLY,
    tag: 'System',
    summary: 'Every signed in session of every account (Superadmin)',
    response: sessionListDto,
  },
  async ({ db, now, sessionId }) => ({ data: await listAllSessions(db, now, sessionId) }),
);
