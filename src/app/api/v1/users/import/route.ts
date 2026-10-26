import { csvImportBody, importResultDto } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { importBas } from '@/server/services/org';

export const POST = route(
  {
    method: 'POST',
    path: '/users/import',
    access: MANAGER_ONLY,
    tag: 'Users',
    summary: 'Import BA accounts from CSV (username, full_name, region; email, phone)',
    body: csvImportBody,
    response: importResultDto,
  },
  async ({ db, user, body, context, now }) => ({
    data: await importBas(db, context, user, body.csv, body.dryRun, now),
  }),
);
