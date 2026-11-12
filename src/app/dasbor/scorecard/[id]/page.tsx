import type { Metadata } from 'next';
import { ScorecardDetail } from '@/components/dash/scorecard-detail';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.admin.scorecard.title };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireUser(['MANAGER', 'SPV']);
  const { id } = await params;
  return <ScorecardDetail id={id} />;
}
