import { matrixDto } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { getValueMatrix } from '@/server/services/classification';

export const GET = route(
  {
    method: 'GET',
    path: '/classification/matrix',
    access: MANAGER_ONLY,
    tag: 'Classification',
    summary:
      'Stores in rows and hand typed variables in columns, with the rules that use each column',
    response: matrixDto,
  },
  async ({ db, now }) => ({ data: await getValueMatrix(db, now) }),
);
