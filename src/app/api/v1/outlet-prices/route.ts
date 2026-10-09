import { createPriceBody, page, priceDto, priceListQuery } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { createPrice, listPrices } from '@/server/services/prices';

export const GET = route(
  {
    method: 'GET',
    path: '/outlet-prices',
    access: 'spv',
    tag: 'Outlet prices',
    summary: 'List outlet price overrides',
    query: priceListQuery,
    response: page(priceDto),
  },
  async ({ db, query }) => ({
    data: await listPrices(db, {
      outletId: query.outletId,
      productId: query.productId,
      limit: query.limit,
      cursor: query.cursor,
    }),
  }),
);

export const POST = route(
  {
    method: 'POST',
    path: '/outlet-prices',
    access: 'spv',
    tag: 'Outlet prices',
    summary: 'Add a price override. Ranges for one outlet and product never overlap',
    body: createPriceBody,
    response: priceDto,
    successStatus: 201,
  },
  async ({ db, body, context }) => ({ data: await createPrice(db, context, body) }),
);
