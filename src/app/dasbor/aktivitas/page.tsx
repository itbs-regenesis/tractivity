import type { Metadata } from 'next';
import { ActivityScreen } from '@/components/dash/activity-screen';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.admin.activity.title };

export default async function Page() {
  await requireUser(['MANAGER', 'SPV']);
  return <ActivityScreen />;
}
