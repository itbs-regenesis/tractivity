import type { ReactNode } from 'react';
import { BaShell } from '@/components/app-shell/ba-shell';
import { IdleGuard } from '@/components/feedback/idle-guard';
import { NotificationGate } from '@/components/notifications/notification-gate';
import { requireUser } from '@/server/auth/current-user';
import { sessionPolicy } from '@/server/auth/sessions';
import { getDb } from '@/server/db/client';
import { getTheme } from '@/server/theme';

export default async function BaLayout({ children }: { children: ReactNode }) {
  const user = await requireUser(['BA']);
  const policy = await sessionPolicy(getDb());
  return (
    <BaShell theme={await getTheme()} userId={user.id}>
      <IdleGuard idleMinutes={Math.round(policy.idleMs / 60000)} staff={false} />
      <NotificationGate staff={false} />
      {children}
    </BaShell>
  );
}
