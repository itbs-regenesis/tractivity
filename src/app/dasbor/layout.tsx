import type { ReactNode } from 'react';
import { DashShell } from '@/components/app-shell/dash-shell';
import { requireUser } from '@/server/auth/current-user';
import { getTheme } from '@/server/theme';

export default async function DashLayout({ children }: { children: ReactNode }) {
  const user = await requireUser(['MANAGER', 'SPV']);
  return (
    <DashShell theme={await getTheme()} variant={user.role === 'MANAGER' ? 'manager' : 'spv'}>
      {children}
    </DashShell>
  );
}
