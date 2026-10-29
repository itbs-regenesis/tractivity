import { idParams } from '@/lib/api-schemas';
import { reasonBody, shiftDto } from '@/lib/api-schemas-work';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { closeShiftForBa } from '@/server/services/shifts';

export const POST = route(
  {
    method: 'POST',
    path: '/shifts/{id}/close',
    access: MANAGER_ONLY,
    tag: 'Work day',
    summary:
      'Close a work day on behalf of the BA who forgot (Manager, with a reason; no closing count)',
    params: idParams,
    body: reasonBody,
    response: shiftDto,
  },
  async ({ db, params, body, context, now }) => ({
    data: await closeShiftForBa(db, context, params.id, body.reason, now),
  }),
);
