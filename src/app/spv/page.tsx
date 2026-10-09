import { Gauge } from 'lucide-react';
import type { Metadata } from 'next';
import { EmptyState } from '@/components/states/empty-state';
import { id } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: id.shell.spv.dashboardTitle };

export default async function SpvDashboardPage() {
  await requireUser('spv');
  return (
    <>
      <h1 className="mb-6 text-2xl font-bold tracking-tight">{id.shell.spv.dashboardTitle}</h1>
      <EmptyState icon={Gauge} title={id.shell.spv.emptyTitle} body={id.shell.spv.emptyBody} />
    </>
  );
}
