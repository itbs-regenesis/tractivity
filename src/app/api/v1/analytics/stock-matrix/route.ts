import { stockMatrixDto } from '@/lib/api-schemas-analytics';
import { route } from '@/server/http/api';
import { stockMatrix } from '@/server/services/analytics';

export const GET = route(
  {
    method: 'GET',
    path: '/analytics/stock-matrix',
    access: 'spv',
    tag: 'Analytics',
    summary: 'On hand per SKU and outlet for every active outlet',
    response: stockMatrixDto,
  },
  async ({ db }) => ({ data: await stockMatrix(db) }),
);
