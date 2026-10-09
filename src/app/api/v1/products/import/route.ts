import { importBody, importResultDto } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { importProducts } from '@/server/services/product-import';

export const POST = route(
  {
    method: 'POST',
    path: '/products/import',
    access: 'spv',
    tag: 'Products',
    summary: 'Import products from CSV. dryRun=true reports what would change without writing',
    body: importBody,
    response: importResultDto,
  },
  async ({ db, body, context }) => ({
    data: await importProducts(db, context, body.csv, body.dryRun),
  }),
);
