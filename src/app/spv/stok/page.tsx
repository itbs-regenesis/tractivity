import type { Metadata } from 'next';
import { SpvStockScreen } from '@/components/stock/spv-stock-screen';
import { id } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: id.spvStock.title };

export default async function Page() {
  await requireUser('spv');
  return <SpvStockScreen />;
}
