import { idParams } from '@/lib/api-schemas';
import { uploadResultDto } from '@/lib/api-schemas-guardian';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { getUpload } from '@/server/services/guardian';

export const GET = route(
  {
    method: 'GET',
    path: '/guardian/reports/{id}',
    access: MANAGER_ONLY,
    tag: 'Guardian',
    summary: 'A report that is being imported: preview, suggested mapping and saved templates',
    params: idParams,
    response: uploadResultDto,
  },
  async ({ db, params }) => ({ data: await getUpload(db, params.id) }),
);
