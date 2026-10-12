import { markReadBody, unreadCountDto } from '@/lib/api-schemas-requests';
import { route } from '@/server/http/api';
import { markRead, unreadCount } from '@/server/services/notifications';

export const POST = route(
  {
    method: 'POST',
    path: '/notifications/read',
    access: 'user',
    tag: 'Notifications',
    summary: "Mark some or all of the user's own notifications as read; returns the unread count",
    body: markReadBody,
    response: unreadCountDto,
  },
  async ({ db, user, body, now }) => {
    await markRead(db, user.id, body, now);
    return { data: { count: await unreadCount(db, user.id) } };
  },
);
