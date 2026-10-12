import { unreadCountDto } from '@/lib/api-schemas-requests';
import { route } from '@/server/http/api';
import { unreadCount } from '@/server/services/notifications';

export const GET = route(
  {
    method: 'GET',
    path: '/notifications/unread-count',
    access: 'user',
    tag: 'Notifications',
    summary: 'How many notifications the signed in user has not read',
    response: unreadCountDto,
  },
  async ({ db, user }) => ({ data: { count: await unreadCount(db, user.id) } }),
);
