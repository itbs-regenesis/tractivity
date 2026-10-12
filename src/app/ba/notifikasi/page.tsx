import type { Metadata } from 'next';
import { NotificationsScreen } from '@/components/notifications/notifications-screen';
import { id } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: id.inbox.title };

export default async function Page() {
  await requireUser('sales');
  return <NotificationsScreen audience="ba" />;
}
