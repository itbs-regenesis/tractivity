import { storeVariableBody, storeVariableDto } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { saveStoreVariable } from '@/server/services/classification';

export const POST = route(
  {
    method: 'POST',
    path: '/classification/variables',
    access: MANAGER_ONLY,
    tag: 'Classification',
    summary: 'Add a measurement variable of a store, or change one (a given key updates it)',
    body: storeVariableBody,
    response: storeVariableDto,
  },
  async ({ db, body, context, now }) => ({
    data: await saveStoreVariable(db, context, body, now),
  }),
);
