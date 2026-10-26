import type { Metadata } from 'next';
import { AccountView } from '@/components/account/account-view';
import { id as t } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.account.title };

export default async function DashAccountPage() {
  const user = await requireUser(['MANAGER', 'SPV']);
  return <AccountView user={user} />;
}
