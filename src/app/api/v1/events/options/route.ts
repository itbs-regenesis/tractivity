import { eventOptionsDto } from '@/lib/api-schemas-events';
import { route } from '@/server/http/api';
import { ANY_ROLE } from '@/server/http/roles';
import { eventOptions } from '@/server/services/events';

export const GET = route(
  {
    method: 'GET',
    path: '/events/options',
    access: ANY_ROLE,
    tag: 'Events',
    summary: 'The stores and products offered by the event form (a DA gets their own stores)',
    response: eventOptionsDto,
  },
  async ({ db, user }) => ({ data: await eventOptions(db, user) }),
);
