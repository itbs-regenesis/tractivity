import type { Metadata } from 'next';
import { HistoryScreen } from '@/components/ba/history-screen';
import { id as t } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.ba.history.title };

export default async function HistoryPage() {
  await requireUser(['BA']);
  return <HistoryScreen />;
}
