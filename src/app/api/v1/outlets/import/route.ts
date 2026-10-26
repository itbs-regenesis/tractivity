import { csvImportBody, importResultDto } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { importOutlets } from '@/server/services/org';

export const POST = route(
  {
    method: 'POST',
    path: '/outlets/import',
    access: MANAGER_ONLY,
    tag: 'Master data',
    summary: 'Import outlets from CSV (region, name, city; opens_at, closes_at, is_active)',
    body: csvImportBody,
    response: importResultDto,
  },
  async ({ db, body, context }) => ({
    data: await importOutlets(db, context, body.csv, body.dryRun),
  }),
);
