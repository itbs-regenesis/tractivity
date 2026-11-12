import type { Metadata } from 'next';
import { KpiScreen } from '@/components/dash/kpi-screen';
import { businessDateOf } from '@/domain/dates';
import { isManagerRole } from '@/domain/enums';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.dash.kpi.title };

export default async function Page() {
  const user = await requireUser(['MANAGER', 'SPV']);
  return <KpiScreen today={businessDateOf(new Date())} isManager={isManagerRole(user.role)} />;
}
