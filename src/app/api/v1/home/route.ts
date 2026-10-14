import { AppError } from '@/domain/errors';
import { homeDto } from '@/lib/api-schemas-targets';
import { route } from '@/server/http/api';
import { buildHome } from '@/server/services/home';
import { getActiveOutlet } from '@/server/services/outlet-session';

export const GET = route(
  {
    method: 'GET',
    path: '/home',
    access: 'sales',
    tag: 'Targets',
    summary: 'The BA home: today, monthly target rings and pace, SKUs to push, low stock, requests',
    response: homeDto,
  },
  async ({ db, now, user }) => {
    const active = await getActiveOutlet(db, user.id, now);
    if (!active) throw new AppError('OUTLET_NOT_ACTIVE');
    return { data: await buildHome(db, user, active.outlet, now) };
  },
);
