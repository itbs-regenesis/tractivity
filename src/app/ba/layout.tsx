import type { ReactNode } from 'react';
import { BaShell } from '@/components/app-shell/ba-shell';
import { requireUser } from '@/server/auth/current-user';
import { getTheme } from '@/server/theme';

export default async function BaLayout({ children }: { children: ReactNode }) {
  const user = await requireUser(['BA']);
  return (
    <BaShell theme={await getTheme()} userId={user.id}>
      {children}
    </BaShell>
  );
}
