import { matrixBulkBody, matrixBulkDto } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { setStoreVariableValues } from '@/server/services/classification';

export const POST = route(
  {
    method: 'POST',
    path: '/classification/matrix/bulk',
    access: MANAGER_ONLY,
    tag: 'Classification',
    summary:
      'Write many hand typed values at once (the matrix, or a paste from a spreadsheet); equal values are skipped',
    body: matrixBulkBody,
    response: matrixBulkDto,
  },
  async ({ db, user, body, context, now }) => ({
    data: await setStoreVariableValues(db, context, user, body.entries, now),
  }),
);
