import type { YearMonth } from '@/domain/dates';
import { reconciliationDto, reconciliationQuery } from '@/lib/api-schemas-guardian';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { reconciliation } from '@/server/services/guardian';

export const GET = route(
  {
    method: 'GET',
    path: '/guardian/reconciliation',
    access: STAFF,
    limit: 'heavy',
    tag: 'Guardian',
    summary: 'Claims versus Guardian per outlet, product and DA for a month (view only for an SPV)',
    query: reconciliationQuery,
    response: reconciliationDto,
  },
  async ({ db, query }) => ({ data: await reconciliation(db, query.month as YearMonth) }),
);
