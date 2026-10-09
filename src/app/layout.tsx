import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { NonceBridge } from '@/components/nonce-bridge';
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
  const nonce = (await headers()).get('x-nonce') ?? '';

  return (
    <html lang="id" data-theme={theme === 'system' ? undefined : theme}>
      <body>
        <NonceBridge nonce={nonce} />
        {children}
      </body>
    </html>
  );
}
