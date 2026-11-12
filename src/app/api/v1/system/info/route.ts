import { systemInfoDto } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { SUPERADMIN_ONLY } from '@/server/http/roles';
import { getSystemInfo } from '@/server/services/system';

export const GET = route(
  {
    method: 'GET',
    path: '/system/info',
    access: SUPERADMIN_ONLY,
    tag: 'System',
    summary: 'Application and database health, table sizes, demo data and backups (Superadmin)',
    response: systemInfoDto,
  },
  async ({ db, now }) => ({ data: await getSystemInfo(db, now) }),
);
