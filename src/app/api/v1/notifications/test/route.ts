import { AppError } from '@/domain/errors';
import { testResultDto } from '@/lib/api-schemas-notify';
import { route } from '@/server/http/api';
import { ANY_ROLE } from '@/server/http/roles';
import { createWebPushSender, sendTest } from '@/server/services/notifications';

export const POST = route(
  {
    method: 'POST',
    path: '/notifications/test',
    access: ANY_ROLE,
    limit: 'heavy',
    tag: 'Notifications',
    summary: 'Send a test notification to your own devices',
    response: testResultDto,
  },
  async ({ db, user, now }) => {
    const send = await createWebPushSender();
    if (!send) throw new AppError('NOTIFICATIONS_OFF');
    return { data: { sent: await sendTest(db, send, user.id, now) } };
  },
);
