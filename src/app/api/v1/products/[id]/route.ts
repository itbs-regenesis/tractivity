import { idParams, productDto, updateProductBody } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { updateProduct } from '@/server/services/products';

export const PATCH = route(
  {
    method: 'PATCH',
    path: '/products/{id}',
    access: 'spv',
    tag: 'Products',
    summary: 'Edit or deactivate a product (the SKU code never changes)',
    params: idParams,
    body: updateProductBody,
    response: productDto,
  },
  async ({ db, params, body, context }) => ({
    data: await updateProduct(db, context, params.id, {
      ...(body.name !== undefined && { name: body.name }),
      ...(body.category !== undefined && { category: body.category }),
      ...(body.variantSize !== undefined && { variantSize: body.variantSize }),
      ...(body.barcode !== undefined && { barcode: body.barcode }),
      ...(body.basePrice !== undefined && { basePrice: body.basePrice }),
      ...(body.imageUrl !== undefined && { imageUrl: body.imageUrl }),
      ...(body.isActive !== undefined && { isActive: body.isActive }),
      ...(body.sortOrder !== undefined && { sortOrder: body.sortOrder }),
    }),
  }),
);
