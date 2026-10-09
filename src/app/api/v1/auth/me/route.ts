import { meDto } from '@/lib/api-schemas';
import { route } from '@/server/http/api';

export const GET = route(
  {
    method: 'GET',
    path: '/auth/me',
    access: 'user',
    allowPasswordChange: true,
    tag: 'Auth',
    summary: 'The signed in user',
    response: meDto,
  },
  async ({ user }) => ({ data: user }),
);
