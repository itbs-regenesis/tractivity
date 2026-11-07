import { page } from '@/lib/api-schemas';
import { createSaleBody, saleDto, saleListQuery } from '@/lib/api-schemas-work';
import { route } from '@/server/http/api';
import { ANY_ROLE, BA_ONLY } from '@/server/http/roles';
import { createSale, listSales } from '@/server/services/sales';

export const GET = route(
  {
    method: 'GET',
    path: '/sales',
    access: ANY_ROLE,
    tag: 'Sales',
    summary: 'Sales, newest first (a BA sees only their own)',
    query: saleListQuery,
    response: page(saleDto),
  },
  async ({ db, user, query }) => ({
    data: await listSales(db, {
      actor: user,
      from: query.from,
      to: query.to,
      baId: query.baId,
      outletId: query.outletId,
      regionId: query.regionId,
      voided: query.voided,
      limit: query.limit,
      cursor: query.cursor,
    }),
  }),
);

export const POST = route(
  {
    method: 'POST',
    path: '/sales',
    access: BA_ONLY,
    tag: 'Sales',
    summary: 'Record one customer purchase at the open work day (idempotent on clientUuid)',
    body: createSaleBody,
    response: saleDto,
    successStatus: 201,
  },
  async ({ db, user, body, context, now }) => ({
    data: await createSale(
      db,
      context,
      user,
      {
        clientUuid: body.clientUuid,
        clientTime: body.clientTime ? new Date(body.clientTime) : undefined,
        customer: body.customer,
        items: body.items,
      },
      now,
    ),
  }),
);
