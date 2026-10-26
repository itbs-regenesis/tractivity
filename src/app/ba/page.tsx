import type { Metadata } from 'next';
import { TodayScreen } from '@/components/ba/today-screen';
import { id as t } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.ba.today.title };

export default async function BaHomePage() {
  const user = await requireUser(['BA']);
  return <TodayScreen fullName={user.fullName} />;
}
