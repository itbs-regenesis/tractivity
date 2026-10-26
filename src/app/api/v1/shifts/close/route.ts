import { closeShiftBody, shiftDto } from '@/lib/api-schemas-work';
import { route } from '@/server/http/api';
import { BA_ONLY } from '@/server/http/roles';
import { closeShift } from '@/server/services/shifts';

export const POST = route(
  {
    method: 'POST',
    path: '/shifts/close',
    access: BA_ONLY,
    tag: 'Work day',
    summary: 'End the work day with the closing stock count (idempotent)',
    body: closeShiftBody,
    response: shiftDto,
  },
  async ({ db, user, body, context, now }) => ({
    data: await closeShift(
      db,
      context,
      user,
      {
        shiftId: body.shiftId,
        clientTime: body.clientTime ? new Date(body.clientTime) : undefined,
        counts: body.counts,
      },
      now,
    ),
  }),
);
