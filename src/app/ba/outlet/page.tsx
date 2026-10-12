import type { Metadata } from 'next';
import { OutletPicker } from '@/components/outlet/outlet-picker';
import { id } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';
import { getDb } from '@/server/db/client';
import { getActiveOutlet } from '@/server/services/outlet-session';

export const metadata: Metadata = { title: id.outlet.chooseTitle };

// Where a BA lands on the first open of each business day, and whenever no outlet is chosen.
export default async function ChooseOutletPage() {
  const user = await requireUser('sales');
  const active = await getActiveOutlet(getDb(), user.id, new Date());

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid grid-cols-1 gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{id.outlet.chooseTitle}</h1>
        <p className="text-sm text-muted-foreground">
          {active ? id.outlet.chooseHint : id.outlet.mustChoose}
        </p>
        <p className="text-sm text-muted-foreground">{id.outlet.todayHint}</p>
      </div>
      <OutletPicker currentId={active?.outlet.id ?? null} />
    </div>
  );
}
