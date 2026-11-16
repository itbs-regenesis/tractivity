import { notificationConfigDto, subscribeBody, unsubscribeQuery } from '@/lib/api-schemas-notify';
import { route } from '@/server/http/api';
import { ANY_ROLE } from '@/server/http/roles';
import { subscribe, unsubscribe } from '@/server/services/notifications';

export const POST = route(
  {
    method: 'POST',
    path: '/notifications/subscriptions',
    access: ANY_ROLE,
    tag: 'Notifications',
    summary: 'Save this device so it can receive notifications (moves it if another person had it)',
    body: subscribeBody,
    response: notificationConfigDto,
    successStatus: 201,
  },
  async ({ db, user, body, context, now }) => ({
    data: await subscribe(db, context, user, body, now),
  }),
);

export const DELETE = route(
  {
    method: 'DELETE',
    path: '/notifications/subscriptions',
    access: ANY_ROLE,
    tag: 'Notifications',
    summary: 'Forget this device (only the callers own)',
    query: unsubscribeQuery,
    response: notificationConfigDto,
  },
  async ({ db, user, query, context }) => ({
    data: await unsubscribe(db, context, user, query.endpoint),
  }),
);
