import type { Metadata } from 'next';
import { TrafficScreen } from '@/components/dash/traffic-screen';
import { businessDateOf } from '@/domain/dates';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.dash.traffic.title };

export default async function Page() {
  await requireUser(['MANAGER', 'SPV']);
  return <TrafficScreen today={businessDateOf(new Date())} canExport />;
}
