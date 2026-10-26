import { idParams } from '@/lib/api-schemas';
import { shiftDetailDto } from '@/lib/api-schemas-work';
import { route } from '@/server/http/api';
import { ANY_ROLE } from '@/server/http/roles';
import { getShiftDetail } from '@/server/services/shifts';

export const GET = route(
  {
    method: 'GET',
    path: '/shifts/{id}',
    access: ANY_ROLE,
    tag: 'Work day',
    summary: 'One work day with its stock counts (a BA sees only their own)',
    params: idParams,
    response: shiftDetailDto,
  },
  async ({ db, user, params }) => ({ data: await getShiftDetail(db, user, params.id) }),
);
