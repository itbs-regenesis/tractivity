import type { Metadata } from 'next';
import { Dashboard } from '@/components/dashboard/dashboard';
import { id } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: id.shell.spv.dashboardTitle };

export default async function SpvDashboardPage() {
  await requireUser('spv');
  return <Dashboard />;
}
