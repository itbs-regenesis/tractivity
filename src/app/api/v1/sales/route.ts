import { page } from '@/lib/api-schemas';
import {
  createSaleBody,
  createSaleResultDto,
  saleSummaryDto,
  salesQuery,
} from '@/lib/api-schemas-sales';
import { route } from '@/server/http/api';
import { createSale, listSales } from '@/server/services/sales';

export const GET = route(
  {
    method: 'GET',
    path: '/sales',
    access: 'user',
    tag: 'Sales',
    summary: 'Sales, newest first: a BA sees their own, a supervisor sees all with filters',
    query: salesQuery,
    response: page(saleSummaryDto),
  },
  async ({ db, now, user, query }) => ({ data: await listSales(db, user, query, now) }),
);

export const POST = route(
  {
    method: 'POST',
    path: '/sales',
    access: 'user',
    tag: 'Sales',
    summary:
      'Record a sale. The server re-prices; a different total returns PRICE_CHANGED. Retrying a clientUuid returns the saved sale',
    body: createSaleBody,
    response: createSaleResultDto,
    successStatus: 201,
  },
  async ({ db, now, user, body, context }) => {
    const result = await createSale(db, context, user, body, now);
    return { data: result, status: result.replayed ? 200 : 201 };
  },
);
