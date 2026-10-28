import { defineConfig, devices } from '@playwright/test';
import { APP_DB_URL, E2E_APP_SECRET, E2E_PORT, ORIGIN } from './tests/e2e/env';

// Measuring tools, not tests: design screenshots (pnpm tools:shots) and performance numbers
// (pnpm tools:perf). They run against the production build and the same rebuilt e2e database as
// the e2e suite, so do not run them at the same time as that suite.
export default defineConfig({
  testDir: 'tests/tools',
  globalSetup: './tests/e2e/global-setup.ts',
  workers: 1,
  timeout: 600_000,
  reporter: [['list']],
  use: { baseURL: ORIGIN, locale: 'id-ID', timezoneId: 'Asia/Jakarta' },
  projects: [{ name: 'desktop', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node scripts/start-standalone.mjs',
    url: `${ORIGIN}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      PORT: String(E2E_PORT),
      APP_URL: ORIGIN,
      DATABASE_URL: APP_DB_URL,
      APP_SECRET: E2E_APP_SECRET,
      ANOMALY_JOB: 'off',
      E2E_ROUTES: 'on',
      LOG_LEVEL: 'warn',
    },
  },
});
