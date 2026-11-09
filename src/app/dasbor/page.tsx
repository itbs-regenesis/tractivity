import type { Metadata } from 'next';
import { OverviewScreen } from '@/components/dash/overview-screen';
import { businessDateOf } from '@/domain/dates';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.dash.overview.title };

export default async function Page() {
  const user = await requireUser(['MANAGER', 'SPV']);
  return (
    <OverviewScreen
      today={businessDateOf(new Date())}
      canExport
      isManager={user.role === 'MANAGER'}
    />
  );
}
