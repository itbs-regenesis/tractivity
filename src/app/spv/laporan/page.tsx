import type { Metadata } from 'next';
import { MonthlyReport } from '@/components/report/monthly-report';
import { id } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: id.report.title };

export default async function Page() {
  await requireUser('spv');
  return <MonthlyReport />;
}
