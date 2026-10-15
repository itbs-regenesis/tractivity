import { page } from '@/lib/api-schemas';
import { ledgerQuery, ledgerRowDto } from '@/lib/api-schemas-analytics';
import { route } from '@/server/http/api';
import { ledgerOf } from '@/server/services/analytics';

export const GET = route(
  {
    method: 'GET',
    path: '/stock/ledger',
    access: 'spv',
    tag: 'Stock',
    summary: 'The movements of one SKU at one outlet, newest first, with the balance after each',
    query: ledgerQuery,
    response: page(ledgerRowDto),
  },
  async ({ db, query }) => ({ data: await ledgerOf(db, query) }),
);
