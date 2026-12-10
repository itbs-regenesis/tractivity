import { idParams, okDto } from '@/lib/api-schemas';
import { eventBody, eventDto } from '@/lib/api-schemas-events';
import { route } from '@/server/http/api';
import { ANY_ROLE } from '@/server/http/roles';
import { removeEvent, updateEvent } from '@/server/services/events';

export const PUT = route(
  {
    method: 'PUT',
    path: '/events/{id}',
    access: ANY_ROLE,
    tag: 'Events',
    summary: 'Change an event (staff any event, a DA only their own)',
    params: idParams,
    body: eventBody,
    response: eventDto,
  },
  async ({ db, user, params, body, context, now }) => ({
    data: await updateEvent(db, context, user, params.id, body, now),
  }),
);

export const DELETE = route(
  {
    method: 'DELETE',
    path: '/events/{id}',
    access: ANY_ROLE,
    tag: 'Events',
    summary: 'Remove an event (hidden and kept for the audit log; a DA only their own)',
    params: idParams,
    response: okDto,
  },
  async ({ db, user, params, context, now }) => {
    await removeEvent(db, context, user, params.id, now);
    return { data: { ok: true } };
  },
);
