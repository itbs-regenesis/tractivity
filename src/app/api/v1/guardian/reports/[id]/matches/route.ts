import { idParams } from '@/lib/api-schemas';
import { confirmMatchBody, matchSummaryDto } from '@/lib/api-schemas-guardian';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { confirmMatch, matchSummary } from '@/server/services/guardian';

export const GET = route(
  {
    method: 'GET',
    path: '/guardian/reports/{id}/matches',
    access: MANAGER_ONLY,
    tag: 'Guardian',
    summary: 'Which outlet and product names matched, and which still need an answer',
    params: idParams,
    response: matchSummaryDto,
  },
  async ({ db, params }) => ({ data: await matchSummary(db, params.id) }),
);

export const POST = route(
  {
    method: 'POST',
    path: '/guardian/reports/{id}/matches',
    access: MANAGER_ONLY,
    tag: 'Guardian',
    summary: 'Confirm which outlet or product a name in the report is (remembered as an alias)',
    params: idParams,
    body: confirmMatchBody,
    response: matchSummaryDto,
  },
  async ({ db, params, body, context }) => ({
    data: await confirmMatch(db, context, params.id, body),
  }),
);
