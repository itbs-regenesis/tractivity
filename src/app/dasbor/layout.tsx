import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { DashShell } from '@/components/app-shell/dash-shell';
import { rolesForDashPath } from '@/components/app-shell/nav-config';
import { IdleGuard } from '@/components/feedback/idle-guard';
import { NotificationGate } from '@/components/notifications/notification-gate';
import { requireUser } from '@/server/auth/current-user';
import { sessionPolicy } from '@/server/auth/sessions';
import { getDb } from '@/server/db/client';
import { getTheme } from '@/server/theme';

export default async function DashLayout({ children }: { children: ReactNode }) {
  const path = (await headers()).get('x-pathname') ?? '/dasbor';
  const user = await requireUser(rolesForDashPath(path));
  const policy = await sessionPolicy(getDb());
  return (
    <DashShell
      theme={await getTheme()}
      variant={
        user.role === 'SUPERADMIN' ? 'superadmin' : user.role === 'MANAGER' ? 'manager' : 'spv'
      }
      person={{
        name: user.fullName,
        role:
          user.role === 'SUPERADMIN' ? 'SUPERADMIN' : user.role === 'MANAGER' ? 'MANAGER' : 'SPV',
      }}
    >
      <IdleGuard idleMinutes={Math.round(policy.idleMs / 60000)} staff />
      <NotificationGate staff />
      {children}
    </DashShell>
  );
}
