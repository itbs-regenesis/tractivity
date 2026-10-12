import { directEntryBody, directEntryResultDto } from '@/lib/api-schemas-requests';
import { route } from '@/server/http/api';
import { directStockEntry } from '@/server/services/direct-entry';

export const POST = route(
  {
    method: 'POST',
    path: '/stock/direct',
    access: 'spv',
    tag: 'Stock',
    summary: 'Supervisor direct entry: post a restock or an adjustment immediately, with a reason',
    body: directEntryBody,
    response: directEntryResultDto,
    successStatus: 201,
  },
  async ({ db, user, body, context }) => ({
    data: await directStockEntry(db, context, user.id, body),
  }),
);
