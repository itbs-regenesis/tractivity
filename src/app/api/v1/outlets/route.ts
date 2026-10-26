import { createOutletBody, outletDto, outletListQuery, page } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { MANAGER_ONLY, STAFF } from '@/server/http/roles';
import { createOutlet, listOutlets } from '@/server/services/org';

export const GET = route(
  {
    method: 'GET',
    path: '/outlets',
    access: STAFF,
    tag: 'Master data',
    summary: 'List outlets',
    query: outletListQuery,
    response: page(outletDto),
  },
  async ({ db, query }) => ({
    data: await listOutlets(db, {
      q: query.q,
      regionId: query.regionId,
      includeInactive: query.includeInactive === 'true',
      limit: query.limit,
      cursor: query.cursor,
    }),
  }),
);

export const POST = route(
  {
    method: 'POST',
    path: '/outlets',
    access: MANAGER_ONLY,
    tag: 'Master data',
    summary: 'Create an outlet',
    body: createOutletBody,
    response: outletDto,
    successStatus: 201,
  },
  async ({ db, body, context }) => ({ data: await createOutlet(db, context, body) }),
);
