import type { Metadata } from 'next';
import { HistoryScreen } from '@/components/history/history-screen';
import { businessDateOf } from '@/domain/dates';
import { id } from '@/lib/i18n/id';
import { requireActiveOutlet, requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: id.history.title };

export default async function HistoryPage() {
  const user = await requireUser('sales');
  await requireActiveOutlet(user);
  return <HistoryScreen todayDate={businessDateOf(new Date())} />;
}
