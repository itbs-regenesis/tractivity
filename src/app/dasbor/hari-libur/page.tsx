import type { Metadata } from 'next';
import { DaysOffScreen } from '@/components/dash/days-off-screen';
import { businessDateOf } from '@/domain/dates';
import { isManagerRole } from '@/domain/enums';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.dash.daysOff.title };

export default async function Page() {
  const user = await requireUser(['MANAGER', 'SPV']);
  return <DaysOffScreen today={businessDateOf(new Date())} isManager={isManagerRole(user.role)} />;
}
