import type { Metadata } from 'next';
import { HelpView } from '@/components/help/help-view';
import { idHelp } from '@/lib/i18n/id-help';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: idHelp.title };

export default async function DashHelpPage() {
  const user = await requireUser(['MANAGER', 'SPV']);
  return <HelpView audience="staff" role={user.role} />;
}
