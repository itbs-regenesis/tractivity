import { notificationConfigDto } from '@/lib/api-schemas-notify';
import { route } from '@/server/http/api';
import { ANY_ROLE } from '@/server/http/roles';
import { getNotificationConfig } from '@/server/services/notifications';

export const GET = route(
  {
    method: 'GET',
    path: '/notifications',
    access: ANY_ROLE,
    tag: 'Notifications',
    summary: 'Whether push notifications are set up, and the switches and devices of the caller',
    response: notificationConfigDto,
  },
  async ({ db, user }) => ({ data: await getNotificationConfig(db, user) }),
);
