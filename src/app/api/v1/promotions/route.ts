import { z } from 'zod';
import { promotionAdminDto, promotionBody, savePromotionResultDto } from '@/lib/api-schemas-admin';
import { route } from '@/server/http/api';
import { listPromotionsAdmin, savePromotion } from '@/server/services/promotion-admin';

export const GET = route(
  {
    method: 'GET',
    path: '/promotions',
    access: 'spv',
    tag: 'Promotions',
    summary: 'All promotions with their scope and status',
    response: z.object({ items: z.array(promotionAdminDto) }),
  },
  async ({ db }) => ({ data: { items: await listPromotionsAdmin(db) } }),
);

export const POST = route(
  {
    method: 'POST',
    path: '/promotions',
    access: 'spv',
    tag: 'Promotions',
    summary: 'Create a promotion; ambiguous overlaps come back as warnings',
    body: promotionBody,
    response: savePromotionResultDto,
    successStatus: 201,
  },
  async ({ db, user, body, context }) => ({
    data: await savePromotion(db, context, user.id, null, body),
  }),
);
