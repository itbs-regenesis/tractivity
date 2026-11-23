import { ratioHistoryDto } from '@/lib/api-schemas-guardian';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { ratioHistory } from '@/server/services/guardian';

export const GET = route(
  {
    method: 'GET',
    path: '/guardian/ratios',
    access: STAFF,
    limit: 'heavy',
    tag: 'Guardian',
    summary: 'Verified share of claims per DA and month over all final reports',
    response: ratioHistoryDto,
  },
  async ({ db }) => ({ data: await ratioHistory(db) }),
);
