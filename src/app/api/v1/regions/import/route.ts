import { csvImportBody, importResultDto } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { importRegions } from '@/server/services/org';

export const POST = route(
  {
    method: 'POST',
    path: '/regions/import',
    access: MANAGER_ONLY,
    tag: 'Master data',
    summary: 'Import regions from CSV (column: name)',
    body: csvImportBody,
    response: importResultDto,
  },
  async ({ db, body, context }) => ({
    data: await importRegions(db, context, body.csv, body.dryRun),
  }),
);
