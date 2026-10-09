import { AppError } from '@/domain/errors';
import { createOutletBody, outletDto, outletListQuery, page } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { createOutlet, listOutlets } from '@/server/services/outlets';

export const GET = route(
  {
    method: 'GET',
    path: '/outlets',
    access: 'user',
    tag: 'Outlets',
    summary: 'List outlets (a BA sees active outlets only)',
    query: outletListQuery,
    response: page(outletDto),
  },
  async ({ db, user, query }) => {
    const includeInactive = query.includeInactive === 'true';
    if (includeInactive && user.role !== 'spv') throw new AppError('FORBIDDEN');
    return {
      data: await listOutlets(db, {
        includeInactive,
        q: query.q,
        limit: query.limit,
        cursor: query.cursor,
        forUserId: user.role === 'sales' ? user.id : undefined,
      }),
    };
  },
);

export const POST = route(
  {
    method: 'POST',
    path: '/outlets',
    access: 'spv',
    tag: 'Outlets',
    summary: 'Create an outlet',
    body: createOutletBody,
    response: outletDto,
    successStatus: 201,
  },
  async ({ db, body, context }) => ({ data: await createOutlet(db, context, body) }),
);
