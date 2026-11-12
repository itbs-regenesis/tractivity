import { openShiftBody, shiftDto } from '@/lib/api-schemas-work';
import { route } from '@/server/http/api';
import { BA_ONLY } from '@/server/http/roles';
import { openShift } from '@/server/services/shifts';

export const POST = route(
  {
    method: 'POST',
    path: '/shifts/open',
    access: BA_ONLY,
    tag: 'Work day',
    summary: 'Start the work day at an outlet with the opening stock count (idempotent)',
    body: openShiftBody,
    response: shiftDto,
    successStatus: 201,
  },
  async ({ db, user, body, context, now }) => ({
    data: await openShift(
      db,
      context,
      user,
      {
        clientUuid: body.clientUuid,
        outletId: body.outletId,
        workShift: body.workShift,
        clientTime: body.clientTime ? new Date(body.clientTime) : undefined,
        counts: body.counts,
      },
      now,
    ),
  }),
);
