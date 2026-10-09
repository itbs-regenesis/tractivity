import { idParams, priceDto, updatePriceBody } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { setPriceEnd } from '@/server/services/prices';

export const PATCH = route(
  {
    method: 'PATCH',
    path: '/outlet-prices/{id}',
    access: 'spv',
    tag: 'Outlet prices',
    summary: 'End (or reopen) a price range. To change a price, end it and add a new one',
    params: idParams,
    body: updatePriceBody,
    response: priceDto,
  },
  async ({ db, params, body, context }) => ({
    data: await setPriceEnd(db, context, params.id, body.validTo),
  }),
);
