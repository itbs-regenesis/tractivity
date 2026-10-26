import { csvImportBody, importResultDto } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { importProducts } from '@/server/services/products';

export const POST = route(
  {
    method: 'POST',
    path: '/products/import',
    access: MANAGER_ONLY,
    tag: 'Master data',
    summary: 'Import products from CSV (range, name, channel; rrp_idr, barcode_ean, is_active)',
    body: csvImportBody,
    response: importResultDto,
  },
  async ({ db, body, context }) => ({
    data: await importProducts(db, context, body.csv, body.dryRun),
  }),
);
