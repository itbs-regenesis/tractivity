import { createProductBody, page, productDto, productListQuery } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { MANAGER_ONLY, STAFF } from '@/server/http/roles';
import { createProduct, listProducts } from '@/server/services/products';

export const GET = route(
  {
    method: 'GET',
    path: '/products',
    access: STAFF,
    tag: 'Master data',
    summary: 'List products',
    query: productListQuery,
    response: page(productDto),
  },
  async ({ db, query }) => ({
    data: await listProducts(db, {
      q: query.q,
      range: query.range,
      includeInactive: query.includeInactive === 'true',
      limit: query.limit,
      cursor: query.cursor,
    }),
  }),
);

export const POST = route(
  {
    method: 'POST',
    path: '/products',
    access: MANAGER_ONLY,
    tag: 'Master data',
    summary: 'Create a product',
    body: createProductBody,
    response: productDto,
    successStatus: 201,
  },
  async ({ db, body, context }) => ({ data: await createProduct(db, context, body) }),
);
