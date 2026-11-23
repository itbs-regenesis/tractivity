import { manualBulkBody, manualBulkDto } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { setManualClasses } from '@/server/services/classification';

export const POST = route(
  {
    method: 'POST',
    path: '/classification/manual/bulk',
    access: STAFF,
    tag: 'Classification',
    summary: 'Set or clear the manual class of several stores at once (SPV, Manager, Superadmin)',
    body: manualBulkBody,
    response: manualBulkDto,
  },
  async ({ db, user, body, context, now }) => ({
    data: await setManualClasses(db, context, user, body.outletIds, body.classCode, body.note, now),
  }),
);
