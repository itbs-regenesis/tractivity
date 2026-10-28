import { SerwistProvider } from '@serwist/turbopack/react';
import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { FeedbackProvider } from '@/components/feedback/feedback-provider';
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
  icons: {
    icon: [
      { url: '/icons/icon.svg', type: 'image/svg+xml' },
      { url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
    apple: '/icons/apple-touch.png',
  },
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
        {/* cacheOnNavigation and reloadOnOnline stay off: the first would store authenticated
            pages, the second could reload the page and lose an unsaved cart. */}
        <SerwistProvider
          swUrl="/serwist/sw.js"
          disable={process.env.NODE_ENV === 'development'}
          cacheOnNavigation={false}
          reloadOnOnline={false}
        >
          <FeedbackProvider>{children}</FeedbackProvider>
        </SerwistProvider>
      </body>
    </html>
  );
}
