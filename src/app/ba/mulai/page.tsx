import type { Metadata } from 'next';
import { OpenScreen } from '@/components/ba/open-screen';
import { id as t } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.ba.open.title };

export default async function OpenDayPage() {
  await requireUser(['BA']);
  return <OpenScreen />;
}
