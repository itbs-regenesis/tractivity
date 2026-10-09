import type { ReactNode } from 'react';
import { SpvShell } from '@/components/app-shell/spv-shell';
import { getTheme } from '@/server/theme';

export default async function SpvLayout({ children }: { children: ReactNode }) {
  return <SpvShell theme={await getTheme()}>{children}</SpvShell>;
}
