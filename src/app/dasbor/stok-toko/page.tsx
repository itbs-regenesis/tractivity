import type { Metadata } from 'next';
import { StockScreen } from '@/components/dash/stock-screen';
import { isManagerRole } from '@/domain/enums';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.dash.stock.title };

export default async function Page() {
  const user = await requireUser(['MANAGER', 'SPV']);
  return <StockScreen isManager={isManagerRole(user.role)} />;
}
