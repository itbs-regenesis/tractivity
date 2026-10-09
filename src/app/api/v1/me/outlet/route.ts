import { activeOutletDto, selectOutletBody } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { getActiveOutlet, selectOutlet } from '@/server/services/outlet-session';
import { toOutletDto } from '@/server/services/outlets';

export const GET = route(
  {
    method: 'GET',
    path: '/me/outlet',
    access: 'sales',
    tag: 'Outlets',
    summary: 'The outlet the BA works at now (none until chosen each business day)',
    response: activeOutletDto,
  },
  async ({ db, now, user }) => {
    const active = await getActiveOutlet(db, user.id, now);
    return {
      data: {
        outlet: active ? toOutletDto(active.outlet) : null,
        since: active ? active.since.toISOString() : null,
      },
    };
  },
);

export const PUT = route(
  {
    method: 'PUT',
    path: '/me/outlet',
    access: 'sales',
    tag: 'Outlets',
    summary: 'Choose the outlet the BA works at now',
    body: selectOutletBody,
    response: activeOutletDto,
  },
  async ({ db, now, user, body, context }) => {
    const active = await selectOutlet(db, context, user.id, body.outletId, now);
    return {
      data: { outlet: toOutletDto(active.outlet), since: active.since.toISOString() },
    };
  },
);
