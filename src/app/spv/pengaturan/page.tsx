import type { Metadata } from 'next';
import { SettingsScreen } from '@/components/admin/audit-and-settings';
import { id } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: id.settings.title };

export default async function Page() {
  await requireUser('spv');
  return <SettingsScreen />;
}
