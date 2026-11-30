import { withSerwist } from '@serwist/turbopack';
import type { NextConfig } from 'next';

const isProd = process.env.NODE_ENV === 'production';

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  // forbidden() renders src/app/forbidden.tsx (403) for a person who opens another role's page
  experimental: { authInterrupts: true },
  reactStrictMode: true,
  // `next dev` would otherwise write AGENTS.md into the repo. CLAUDE.md already points at the
  // bundled Next docs, and the generated text would re-dirty the tree on every dev run.
  agentRules: false,
  // Native or Node-only packages stay out of the bundle.
  serverExternalPackages: ['pino', 'postgres', 'exceljs'],
  // /api/ready compares the database with this journal at runtime, so the standalone image
  // must contain it (file tracing only follows imports, not files read by path).
  outputFileTracingIncludes: {
    '/api/ready': ['./drizzle/meta/_journal.json'],
  },
  // A file read by a path the tracer cannot resolve (the backup folder from BACKUP_DIR, the
  // migration journal under process.cwd()) makes it copy the whole project into the standalone
  // folder, real data and secrets included. None of these is ever read at run time, so none is
  // traced; scripts/check-standalone.mjs fails the build if one comes back (Revision 9).
  outputFileTracingExcludes: {
    '/*': [
      './.env*',
      './secrets/**',
      './backups/**',
      './data-history/**',
      './data/Data History/**',
      './**/*.xlsx',
      './**/*.pdf',
      './akun-*.csv',
      './docs/**',
      './tests/**',
      './scripts/**',
      './skill/**',
      './playwright-report/**',
      './test-results/**',
      './scratch-*',
    ],
  },
  env: {
    NEXT_PUBLIC_APP_VERSION: process.env.npm_package_version ?? 'dev',
  },
  async headers() {
    return [
      // Fonts and icons never change under the same name: the browser keeps them for a year
      // (fonts) or a week (icons), so a second visit fetches none of them.
      {
        source: '/fonts/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/icons/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=604800' }],
      },
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          // nothing of ours is meant to be embedded or fetched by another site
          { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
          // No device feature is used: camera, microphone and location stay off (the barcode
          // screen is a later step and will open the camera for its own page only).
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
          },
          ...(isProd
            ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]
            : []),
        ],
      },
    ];
  },
};

export default withSerwist(nextConfig);
