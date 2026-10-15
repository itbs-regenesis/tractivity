import { idParams } from '@/lib/api-schemas';
import {
  promotionAdminDto,
  promotionBody,
  savePromotionResultDto,
  statusBody,
} from '@/lib/api-schemas-admin';
import { route } from '@/server/http/api';
import { savePromotion, setPromotionStatus } from '@/server/services/promotion-admin';

export const PUT = route(
  {
    method: 'PUT',
    path: '/promotions/{id}',
    access: 'spv',
    tag: 'Promotions',
    summary: 'Replace a promotion definition; ambiguous overlaps come back as warnings',
    params: idParams,
    body: promotionBody,
    response: savePromotionResultDto,
  },
  async ({ db, user, params, body, context }) => ({
    data: await savePromotion(db, context, user.id, params.id, body),
  }),
);

export const PATCH = route(
  {
    method: 'PATCH',
    path: '/promotions/{id}',
    access: 'spv',
    tag: 'Promotions',
    summary: 'Change only the status of a promotion (activate, pause, expire)',
    params: idParams,
    body: statusBody,
    response: promotionAdminDto,
  },
  async ({ db, params, body, context }) => ({
    data: await setPromotionStatus(db, context, params.id, body.status),
  }),
);
