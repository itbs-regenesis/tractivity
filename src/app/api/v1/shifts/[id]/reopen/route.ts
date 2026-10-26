import { idParams } from '@/lib/api-schemas';
import { reasonBody, shiftDto } from '@/lib/api-schemas-work';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { reopenShift } from '@/server/services/shifts';

export const POST = route(
  {
    method: 'POST',
    path: '/shifts/{id}/reopen',
    access: MANAGER_ONLY,
    tag: 'Work day',
    summary: 'Open a closed work day again (Manager, with a reason)',
    params: idParams,
    body: reasonBody,
    response: shiftDto,
  },
  async ({ db, params, body, context, now }) => ({
    data: await reopenShift(db, context, params.id, body.reason, now),
  }),
);
