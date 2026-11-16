import { z } from 'zod';
import { backupParams } from '@/lib/api-schemas-ops';
import { route } from '@/server/http/api';
import { SUPERADMIN_ONLY } from '@/server/http/roles';
import { readBackup } from '@/server/services/system';

export const GET = route(
  {
    method: 'GET',
    path: '/system/backups/{name}',
    access: SUPERADMIN_ONLY,
    limit: 'export',
    tag: 'System',
    summary: 'Download one backup file the backup service made (Superadmin; audited)',
    params: backupParams,
    response: z.unknown(),
  },
  async ({ db, params, context }) => {
    const { bytes, name } = await readBackup(db, context, params.name);
    return {
      data: null,
      response: new Response(new Uint8Array(bytes), {
        headers: {
          'content-type': 'application/octet-stream',
          'content-length': String(bytes.length),
          'content-disposition': `attachment; filename="${name}"`,
          'x-content-type-options': 'nosniff',
        },
      }),
    };
  },
);
