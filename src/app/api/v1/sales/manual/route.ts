import { managerSaleBody, saleDto } from '@/lib/api-schemas-work';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { createSaleForShift } from '@/server/services/sales';

export const POST = route(
  {
    method: 'POST',
    path: '/sales/manual',
    access: MANAGER_ONLY,
    tag: 'Sales',
    summary: 'Add a sale to a DA work day, open or closed (Manager, with a reason)',
    body: managerSaleBody,
    response: saleDto,
    successStatus: 201,
  },
  async ({ db, user, body, context, now }) => ({
    data: await createSaleForShift(db, context, user, body, now),
  }),
);
