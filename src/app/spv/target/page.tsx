import type { Metadata } from 'next';
import { TargetsScreen } from '@/components/targets/targets-screen';
import { id } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: id.targets.title };

export default async function TargetsPage() {
  await requireUser('spv');
  return <TargetsScreen />;
}
