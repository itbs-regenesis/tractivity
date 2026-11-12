import { storeClassBody, storeClassDto } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { saveStoreClass } from '@/server/services/classification';

export const POST = route(
  {
    method: 'POST',
    path: '/classification/classes',
    access: MANAGER_ONLY,
    tag: 'Classification',
    summary: 'Add a store class, or change one (the code identifies it)',
    body: storeClassBody,
    response: storeClassDto,
  },
  async ({ db, body, context, now }) => ({
    data: await saveStoreClass(db, context, body, now),
  }),
);
