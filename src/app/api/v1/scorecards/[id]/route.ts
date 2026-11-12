import { idParams } from '@/lib/api-schemas';
import { scorecardDetailDto } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { getScorecard } from '@/server/services/scorecards';

export const GET = route(
  {
    method: 'GET',
    path: '/scorecards/{id}',
    access: STAFF,
    tag: 'Scorecards',
    summary: 'One scorecard visit with its answers, the questions as they were, and its pictures',
    params: idParams,
    response: scorecardDetailDto,
  },
  async ({ db, params }) => ({ data: await getScorecard(db, params.id) }),
);
