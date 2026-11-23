import { idParams } from '@/lib/api-schemas';
import { shiftDetailDto, updateCountsBody } from '@/lib/api-schemas-work';
import { route } from '@/server/http/api';
import { BA_OR_MANAGER } from '@/server/http/roles';
import { updateCounts } from '@/server/services/shifts';

export const PUT = route(
  {
    method: 'PUT',
    path: '/shifts/{id}/counts',
    access: BA_OR_MANAGER,
    tag: 'Work day',
    summary:
      'Correct a stock count: a DA the opening count of an open day of their own, a Manager any count with a reason',
    params: idParams,
    body: updateCountsBody,
    response: shiftDetailDto,
  },
  async ({ db, user, params, body, context, now }) => ({
    data: await updateCounts(db, context, user, params.id, body, now),
  }),
);
