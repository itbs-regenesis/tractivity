import type { Metadata } from 'next';
import { StockCheckForm } from '@/components/dash/stock-check-form';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { requireUser } from '@/server/auth/current-user';
import { getDb } from '@/server/db/client';
import { getSettings } from '@/server/services/settings';

export const metadata: Metadata = { title: t.dash.stock.form.title };

export default async function Page() {
  await requireUser(['MANAGER', 'SPV']);
  const settings = await getSettings(getDb());
  return <StockCheckForm maxQty={settings.max_stock_qty} lowLevel={settings.low_stock_units} />;
}
