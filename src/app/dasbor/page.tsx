import type { Metadata } from 'next';
import { OverviewScreen } from '@/components/dash/overview-screen';
import { businessDateOf } from '@/domain/dates';
import { isManagerRole } from '@/domain/enums';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { requireUser } from '@/server/auth/current-user';
import { getDb } from '@/server/db/client';
import { getSetupStatus } from '@/server/services/setup';

export const metadata: Metadata = { title: t.dash.overview.title };

export default async function Page() {
  const user = await requireUser(['MANAGER', 'SPV']);
  const now = new Date();
  // the checklist is for the Manager only, and is worked out here so it is in the first HTML
  const setup = isManagerRole(user.role) ? await getSetupStatus(getDb(), now) : null;
  return <OverviewScreen today={businessDateOf(now)} canExport setup={setup} />;
}
