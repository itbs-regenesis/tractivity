import { createProductBody, page, productDto, productListQuery } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { createProduct, listProducts } from '@/server/services/products';

export const GET = route(
  {
    method: 'GET',
    path: '/products',
    access: 'user',
    tag: 'Products',
    summary: 'List products (a BA sees sellable products only)',
    query: productListQuery,
    response: page(productDto),
  },
  async ({ db, user, query }) => ({
    data: await listProducts(db, {
      onlyActive: user.role === 'sales',
      active: query.active === undefined ? undefined : query.active === 'true',
      q: query.q,
      limit: query.limit,
      cursor: query.cursor,
    }),
  }),
);

export const POST = route(
  {
    method: 'POST',
    path: '/products',
    access: 'spv',
    tag: 'Products',
    summary: 'Create a product',
    body: createProductBody,
    response: productDto,
    successStatus: 201,
  },
  async ({ db, body, context }) => ({ data: await createProduct(db, context, body) }),
);
