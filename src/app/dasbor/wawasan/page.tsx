import type { Metadata } from 'next';
import { InsightsScreen } from '@/components/dash/insights-screen';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.admin.insights.title };

export default async function Page() {
  await requireUser(['MANAGER', 'SPV']);
  return <InsightsScreen />;
}
