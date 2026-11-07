import { idParams } from '@/lib/api-schemas';
import { trafficRevisionsDto } from '@/lib/api-schemas-field';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { trafficRevisions } from '@/server/services/field';

export const GET = route(
  {
    method: 'GET',
    path: '/traffic/{id}/revisions',
    access: STAFF,
    tag: 'Data Traffic',
    summary: 'Every saved version of one work day Data Traffic (id is the shift id), newest first',
    params: idParams,
    response: trafficRevisionsDto,
  },
  async ({ db, params }) => ({ data: await trafficRevisions(db, params.id) }),
);
