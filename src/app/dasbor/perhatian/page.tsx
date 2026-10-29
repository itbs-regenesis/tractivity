import type { Metadata } from 'next';
import { AttentionScreen } from '@/components/dash/attention-screen';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.dash.attention.title };

export default async function Page() {
  await requireUser(['MANAGER', 'SPV']);
  return <AttentionScreen />;
}
