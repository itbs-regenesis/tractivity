import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Toaster } from '@/components/ui/sonner';
import { BRAND } from '@/lib/brand';
import { id } from '@/lib/i18n/id';
import { getTheme } from '@/server/theme';
import '@/styles/globals.css';

export const metadata: Metadata = {
  title: { default: id.app.name, template: `%s | ${id.app.name}` },
  description: id.app.description,
  applicationName: id.app.name,
  appleWebApp: { capable: true, title: id.app.shortName, statusBarStyle: 'default' },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: BRAND.backgroundLight },
    { media: '(prefers-color-scheme: dark)', color: BRAND.backgroundDark },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const theme = await getTheme();

  return (
    <html lang="id" data-theme={theme === 'system' ? undefined : theme}>
      <body>
        {children}
        <Toaster theme={theme} position="top-center" />
      </body>
    </html>
  );
}
