import { z } from 'zod';
import { uuid } from '@/lib/api-schemas';
import { stockWatchDto } from '@/lib/api-schemas-field';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { stockWatch } from '@/server/services/field';

export const GET = route(
  {
    method: 'GET',
    path: '/stock-visits/watch',
    access: STAFF,
    tag: 'Stock visits',
    summary:
      'Every active shop with its newest stock visit and a status: restock advised, low, not checked lately, never checked or fine',
    query: z.object({ regionId: uuid().optional() }),
    response: stockWatchDto,
  },
  async ({ db, query, now }) => ({ data: await stockWatch(db, { regionId: query.regionId }, now) }),
);
