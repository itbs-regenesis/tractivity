import type { Metadata } from 'next';
import { ScorecardScreen } from '@/components/dash/scorecard-screen';
import { businessDateOf } from '@/domain/dates';
import { isManagerRole } from '@/domain/enums';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.admin.scorecard.title };

export default async function Page() {
  const user = await requireUser(['MANAGER', 'SPV']);
  return (
    <ScorecardScreen today={businessDateOf(new Date())} isManager={isManagerRole(user.role)} />
  );
}
