import { notificationConfigDto, preferencesBody } from '@/lib/api-schemas-notify';
import { route } from '@/server/http/api';
import { ANY_ROLE } from '@/server/http/roles';
import { setPreferences } from '@/server/services/notifications';

export const PUT = route(
  {
    method: 'PUT',
    path: '/notifications/preferences',
    access: ANY_ROLE,
    tag: 'Notifications',
    summary: 'Choose which kinds of notification to receive',
    body: preferencesBody,
    response: notificationConfigDto,
  },
  async ({ db, user, body, context, now }) => ({
    data: await setPreferences(db, context, user, body, now),
  }),
);
