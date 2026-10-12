import type { Metadata } from 'next';
import { ApprovalsScreen } from '@/components/requests/approvals-screen';
import { id } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: id.requests.inbox };

export default async function Page() {
  await requireUser('spv');
  return <ApprovalsScreen />;
}
