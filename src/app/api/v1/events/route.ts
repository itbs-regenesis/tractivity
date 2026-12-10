import { eventBody, eventDto, eventListDto, eventListQuery } from '@/lib/api-schemas-events';
import { route } from '@/server/http/api';
import { ANY_ROLE } from '@/server/http/roles';
import { createEvent, listEvents } from '@/server/services/events';

export const GET = route(
  {
    method: 'GET',
    path: '/events',
    access: ANY_ROLE,
    tag: 'Events',
    summary: 'Events and promotions that touch a period (a DA sees their own stores)',
    query: eventListQuery,
    response: eventListDto,
  },
  async ({ db, user, query }) => ({
    data: { items: await listEvents(db, user, query.from, query.to) },
  }),
);

export const POST = route(
  {
    method: 'POST',
    path: '/events',
    access: ANY_ROLE,
    tag: 'Events',
    summary: 'Record an event at one or more stores; for analysis only, it changes no figure',
    body: eventBody,
    response: eventDto,
    successStatus: 201,
  },
  async ({ db, user, body, context }) => ({ data: await createEvent(db, context, user, body) }),
);
