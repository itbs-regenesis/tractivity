import {
  scorecardFieldBody,
  scorecardFieldDto,
  scorecardFieldListDto,
  scorecardFieldQuery,
} from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { MANAGER_ONLY, STAFF } from '@/server/http/roles';
import {
  ensureScorecardDefaults,
  listScorecardFields,
  saveScorecardField,
} from '@/server/services/scorecards';

export const GET = route(
  {
    method: 'GET',
    path: '/scorecard-fields',
    access: STAFF,
    tag: 'Scorecards',
    summary: 'The questions of the store scorecard form (the Manager also sees switched off ones)',
    query: scorecardFieldQuery,
    response: scorecardFieldListDto,
  },
  async ({ db, user, query }) => {
    await ensureScorecardDefaults(db);
    const manager = user.role === 'MANAGER' || user.role === 'SUPERADMIN';
    return {
      data: { items: await listScorecardFields(db, manager && query.includeInactive === 'true') },
    };
  },
);

export const POST = route(
  {
    method: 'POST',
    path: '/scorecard-fields',
    access: MANAGER_ONLY,
    tag: 'Scorecards',
    summary: 'Add a question to the scorecard form, or change one (a given key updates it)',
    body: scorecardFieldBody,
    response: scorecardFieldDto,
  },
  async ({ db, body, context, now }) => ({
    data: await saveScorecardField(db, context, body, now),
  }),
);
