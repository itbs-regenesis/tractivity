import type { ReactNode } from 'react';
import { BaShell } from '@/components/app-shell/ba-shell';
import { getTheme } from '@/server/theme';

export default async function BaLayout({ children }: { children: ReactNode }) {
  return <BaShell theme={await getTheme()}>{children}</BaShell>;
}
