import { SerwistProvider } from '@serwist/turbopack/react';
import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { type ReactNode, Suspense } from 'react';
import { FeedbackProvider } from '@/components/feedback/feedback-provider';
import { TopProgress } from '@/components/feedback/top-progress';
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
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const theme = await getTheme();
  const nonce = (await headers()).get('x-nonce') ?? '';

  return (
    <html lang="id" data-theme={theme}>
      <head>
        {/* Tells the browser which theme the page is, so a tablet that darkens web pages on its
            own (a forced dark mode) leaves the light theme as it is */}
        <meta name="color-scheme" content={theme === 'dark' ? 'dark' : 'only light'} />
        {/* Dark Reader and similar extensions read this and leave the page alone */}
        <meta name="darkreader-lock" />
        <meta
          name="theme-color"
          content={theme === 'dark' ? BRAND.backgroundDark : BRAND.backgroundLight}
        />
        {/* The two faces seen at once are fetched before the stylesheet asks for them, so the
            text does not jump when they arrive. */}
        <link
          rel="preload"
          href="/fonts/quicksand-latin-wght.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/poppins-600-latin.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/poppins-500-latin.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/poppins-700-latin.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/montserrat-digits-wght.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body>
        <NonceBridge nonce={nonce} />
        <Suspense fallback={null}>
          <TopProgress />
        </Suspense>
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
