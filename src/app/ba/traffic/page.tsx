import type { Metadata } from 'next';
import { TrafficScreen } from '@/components/ba/traffic-screen';
import { id as t } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.ba.traffic.title };

export default async function TrafficPage() {
  await requireUser(['BA']);
  return <TrafficScreen />;
}
