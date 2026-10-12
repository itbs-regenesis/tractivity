import { openingBody, openingResultDto } from '@/lib/api-schemas-sales';
import { route } from '@/server/http/api';
import { initializeOutlet, resolveOutletFor } from '@/server/services/stock';

export const POST = route(
  {
    method: 'POST',
    path: '/stock/opening',
    access: 'user',
    tag: 'Stock',
    summary: 'Record the one time opening count of an outlet (every active SKU)',
    body: openingBody,
    response: openingResultDto,
    successStatus: 201,
  },
  async ({ db, now, user, body, context }) => {
    const outlet = await resolveOutletFor(db, user, body.outletId, now);
    return { data: await initializeOutlet(db, context, user.id, outlet.id, body.counts) };
  },
);
