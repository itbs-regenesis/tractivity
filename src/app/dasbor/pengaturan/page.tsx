import type { Metadata } from 'next';
import { SettingsScreen } from '@/components/dash/settings-screen';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.dash.settings.title };

export default async function Page() {
  const user = await requireUser(['MANAGER']);
  return <SettingsScreen isSuperadmin={user.role === 'SUPERADMIN'} />;
}
