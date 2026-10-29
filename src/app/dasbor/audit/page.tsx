import type { Metadata } from 'next';
import { AuditScreen } from '@/components/dash/audit-screen';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.dash.audit.title };

export default async function Page() {
  await requireUser(['MANAGER']);
  return <AuditScreen />;
}
