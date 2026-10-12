import { openingResultDto, openingSkuBody } from '@/lib/api-schemas-sales';
import { route } from '@/server/http/api';
import { initializeSku, resolveOutletFor } from '@/server/services/stock';

export const POST = route(
  {
    method: 'POST',
    path: '/stock/opening/sku',
    access: 'user',
    tag: 'Stock',
    summary: 'Record the one time opening count of a SKU added after the outlet was initialized',
    body: openingSkuBody,
    response: openingResultDto,
    successStatus: 201,
  },
  async ({ db, now, user, body, context }) => {
    const outlet = await resolveOutletFor(db, user, body.outletId, now);
    return {
      data: await initializeSku(db, context, user.id, {
        outletId: outlet.id,
        productId: body.productId,
        countedQty: body.countedQty,
      }),
    };
  },
);
