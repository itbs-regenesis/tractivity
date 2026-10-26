import type { Metadata } from 'next';
import { PerformanceScreen } from '@/components/ba/performance-screen';
import { id as t } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.ba.perf.title };

export default async function PerformancePage() {
  await requireUser(['BA']);
  return <PerformanceScreen />;
}
