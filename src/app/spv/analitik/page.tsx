import type { Metadata } from 'next';
import { AnalyticsScreen } from '@/components/analytics/analytics-screen';
import { id } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: id.analytics.title };

export default async function Page() {
  await requireUser('spv');
  return <AnalyticsScreen />;
}
