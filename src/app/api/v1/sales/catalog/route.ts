import { AppError } from '@/domain/errors';
import { catalogDto } from '@/lib/api-schemas-sales';
import { route } from '@/server/http/api';
import { buildCatalog } from '@/server/services/catalog';
import { getActiveOutlet } from '@/server/services/outlet-session';

export const GET = route(
  {
    method: 'GET',
    path: '/sales/catalog',
    access: 'sales',
    tag: 'Sales',
    summary: 'Products, prices, stock and running promotions for the active outlet of the BA',
    response: catalogDto,
  },
  async ({ db, now, user }) => {
    const active = await getActiveOutlet(db, user.id, now);
    if (!active) throw new AppError('OUTLET_NOT_ACTIVE');
    return { data: await buildCatalog(db, active.outlet.id, now) };
  },
);
