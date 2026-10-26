import type { Metadata } from 'next';
import { UsersScreen } from '@/components/dash/users-screen';
import { id as t } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.dash.users.title };

export default async function Page() {
  const user = await requireUser(['MANAGER', 'SPV']);
  return <UsersScreen me={user.id} isManager={user.role === 'MANAGER'} />;
}
