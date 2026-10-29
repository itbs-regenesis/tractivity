import type { Metadata } from 'next';
import { MasterScreen } from '@/components/dash/master-screen';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.dash.master.title };

export default async function Page() {
  await requireUser(['MANAGER']);
  return <MasterScreen />;
}
