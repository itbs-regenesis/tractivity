import { lockoutListDto } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { SUPERADMIN_ONLY } from '@/server/http/roles';
import { listLockouts } from '@/server/services/system';

export const GET = route(
  {
    method: 'GET',
    path: '/system/lockouts',
    access: SUPERADMIN_ONLY,
    tag: 'System',
    summary: 'Usernames locked out by failed sign ins right now (Superadmin)',
    response: lockoutListDto,
  },
  async ({ db, now }) => ({ data: await listLockouts(db, now) }),
);
