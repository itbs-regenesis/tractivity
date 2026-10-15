import { simulateBody, simulateResultDto } from '@/lib/api-schemas-admin';
import { route } from '@/server/http/api';
import { simulate } from '@/server/services/promotion-admin';

export const POST = route(
  {
    method: 'POST',
    path: '/promotions/simulate',
    access: 'spv',
    tag: 'Promotions',
    summary: 'Price a sample cart at an outlet and time with the real engine; saves nothing',
    body: simulateBody,
    response: simulateResultDto,
  },
  async ({ db, body }) => ({ data: await simulate(db, body) }),
);
