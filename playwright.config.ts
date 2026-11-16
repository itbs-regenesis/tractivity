import { defineConfig, devices } from '@playwright/test';
import { APP_DB_URL, E2E_APP_SECRET, E2E_PORT, E2E_VAPID, ORIGIN } from './tests/e2e/env';

// Tests run against the production standalone build. Run `pnpm build` first (pnpm verify:e2e does).
// The database is a separate one ("tractivity_e2e") rebuilt by tests/e2e/global-setup.ts.
export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 4,
  // Both projects run at once against one server and argon2 hashing is deliberately slow, so
  // the default 5 s for an assertion is too tight under load; 10 s keeps real failures visible.
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: ORIGIN,
    trace: 'retain-on-failure',
    locale: 'id-ID',
    timezoneId: 'Asia/Jakarta',
  },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: 'node scripts/start-standalone.mjs',
    url: `${ORIGIN}/api/health`,
    // The database is rebuilt for every run, so a server left over from an earlier run (with its
    // open connections) must not be reused.
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      PORT: String(E2E_PORT),
      APP_URL: ORIGIN,
      DATABASE_URL: APP_DB_URL,
      APP_SECRET: E2E_APP_SECRET,
      ANOMALY_JOB: 'off',
      NOTIFY_JOB: 'off',
      VAPID_PUBLIC_KEY: E2E_VAPID.publicKey,
      VAPID_PRIVATE_KEY: E2E_VAPID.privateKey,
      // pages that fail on purpose, for the error page tests (never set on a real server)
      E2E_ROUTES: 'on',
      LOG_LEVEL: 'warn',
    },
  },
});
