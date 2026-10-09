import type { ReactNode } from 'react';
import { BaShell } from '@/components/app-shell/ba-shell';
import { requireUser } from '@/server/auth/current-user';
import { getDb } from '@/server/db/client';
import { getActiveOutlet } from '@/server/services/outlet-session';
import { getTheme } from '@/server/theme';

export default async function BaLayout({ children }: { children: ReactNode }) {
  const user = await requireUser('sales');
  const active = await getActiveOutlet(getDb(), user.id, new Date());
  return (
    <BaShell
      theme={await getTheme()}
      outlet={active ? { id: active.outlet.id, name: active.outlet.name } : null}
    >
      {children}
    </BaShell>
  );
}
