import type { Metadata } from 'next';
import { AttainmentScreen } from '@/components/dash/attainment-screen';
import { businessDateOf } from '@/domain/dates';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.dash.attainment.title };

export default async function Page() {
  await requireUser(['MANAGER', 'SPV']);
  return <AttainmentScreen today={businessDateOf(new Date())} />;
}
