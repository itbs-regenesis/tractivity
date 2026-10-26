import { z } from 'zod';
import { shiftListItemDto, shiftListQuery } from '@/lib/api-schemas-work';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { listShifts } from '@/server/services/shifts';

export const GET = route(
  {
    method: 'GET',
    path: '/shifts',
    access: STAFF,
    tag: 'Work day',
    summary: 'Work days of a period with their totals (dashboard)',
    query: shiftListQuery,
    response: z.object({ items: z.array(shiftListItemDto) }),
  },
  async ({ db, query }) => ({ data: { items: await listShifts(db, query) } }),
);
