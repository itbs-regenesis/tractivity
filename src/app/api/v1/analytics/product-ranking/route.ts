import { z } from 'zod';
import { productRankDto, productRankingQuery } from '@/lib/api-schemas-dash';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { rankProducts } from '@/server/services/analytics';

export const GET = route(
  {
    method: 'GET',
    path: '/analytics/product-ranking',
    access: STAFF,
    limit: 'heavy',
    tag: 'Analytics',
    summary: 'Best selling products overall, or for one outlet (forOutletId)',
    query: productRankingQuery,
    response: z.object({ items: z.array(productRankDto) }),
  },
  async ({ db, query }) => ({ data: { items: await rankProducts(db, query) } }),
);
