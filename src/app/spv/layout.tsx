import type { ReactNode } from 'react';
import { SpvShell } from '@/components/app-shell/spv-shell';
import { requireUser } from '@/server/auth/current-user';
import { getTheme } from '@/server/theme';

export default async function SpvLayout({ children }: { children: ReactNode }) {
  await requireUser('spv');
  return <SpvShell theme={await getTheme()}>{children}</SpvShell>;
}
