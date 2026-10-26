import { rangesDto } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { listRanges } from '@/server/services/products';

export const GET = route(
  {
    method: 'GET',
    path: '/products/ranges',
    access: STAFF,
    tag: 'Master data',
    summary: 'The product ranges that exist',
    response: rangesDto,
  },
  async ({ db }) => ({ data: { ranges: await listRanges(db) } }),
);
