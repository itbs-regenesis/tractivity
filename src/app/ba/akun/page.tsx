import type { Metadata } from 'next';
import { AccountView } from '@/components/account/account-view';
import { id } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: id.account.title };

export default async function BaAccountPage() {
  return <AccountView user={await requireUser('sales')} />;
}
