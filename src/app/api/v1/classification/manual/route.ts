import { manualListDto } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { listManualClasses } from '@/server/services/classification';

export const GET = route(
  {
    method: 'GET',
    path: '/classification/manual',
    access: STAFF,
    tag: 'Classification',
    summary:
      'Every store with the class in force, the class the rules give and who set the manual class (SPV, Manager, Superadmin)',
    response: manualListDto,
  },
  async ({ db, now }) => ({ data: await listManualClasses(db, now) }),
);
