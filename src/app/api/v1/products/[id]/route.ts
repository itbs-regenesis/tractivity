import { idParams, productDto, updateProductBody } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { updateProduct } from '@/server/services/products';

export const PATCH = route(
  {
    method: 'PATCH',
    path: '/products/{id}',
    access: MANAGER_ONLY,
    tag: 'Master data',
    summary: 'Edit or deactivate a product',
    params: idParams,
    body: updateProductBody,
    response: productDto,
  },
  async ({ db, params, body, context }) => ({
    data: await updateProduct(db, context, params.id, body),
  }),
);
