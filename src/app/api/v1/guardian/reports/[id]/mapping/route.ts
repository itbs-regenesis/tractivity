import { idParams } from '@/lib/api-schemas';
import { mappingBody, matchSummaryDto } from '@/lib/api-schemas-guardian';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { applyMapping } from '@/server/services/guardian';

export const PUT = route(
  {
    method: 'PUT',
    path: '/guardian/reports/{id}/mapping',
    access: MANAGER_ONLY,
    tag: 'Guardian',
    summary: 'Map the columns (and optionally save the mapping as a template), then match names',
    params: idParams,
    body: mappingBody,
    response: matchSummaryDto,
  },
  async ({ db, params, body, context }) => ({
    data: await applyMapping(db, context, params.id, body.mapping, body.saveTemplateAs),
  }),
);
