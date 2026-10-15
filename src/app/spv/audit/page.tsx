import type { Metadata } from 'next';
import { AuditScreen } from '@/components/admin/audit-and-settings';
import { id } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: id.audit.title };

export default async function Page() {
  await requireUser('spv');
  return <AuditScreen />;
}
