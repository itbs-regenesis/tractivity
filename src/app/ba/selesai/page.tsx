import type { Metadata } from 'next';
import { CloseScreen } from '@/components/ba/close-screen';
import { id as t } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.ba.close.title };

export default async function CloseDayPage({
  searchParams,
}: {
  searchParams: Promise<{ shift?: string }>;
}) {
  await requireUser(['BA']);
  const { shift } = await searchParams;
  return <CloseScreen shiftId={shift} />;
}
