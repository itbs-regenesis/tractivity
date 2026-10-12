import { page } from '@/lib/api-schemas';
import { notificationDto, notificationsQuery } from '@/lib/api-schemas-requests';
import { route } from '@/server/http/api';
import { listNotifications } from '@/server/services/notifications';

export const GET = route(
  {
    method: 'GET',
    path: '/notifications',
    access: 'user',
    tag: 'Notifications',
    summary: "The signed in user's notifications, newest first",
    query: notificationsQuery,
    response: page(notificationDto),
  },
  async ({ db, user, query }) => ({
    data: await listNotifications(db, user.id, {
      limit: query.limit,
      cursor: query.cursor,
      unreadOnly: query.unread === 'true',
    }),
  }),
);
