import type { Metadata } from 'next';
import { SellScreen } from '@/components/ba/sell-screen';
import { id as t } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.ba.sell.title };

export default async function SellPage() {
  await requireUser(['BA']);
  return <SellScreen />;
}
