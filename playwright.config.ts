import { defineConfig, devices } from '@playwright/test';

const PORT = 3100;
const ORIGIN = `http://127.0.0.1:${PORT}`;

// Tests run against the production standalone build. Run `pnpm build` first (pnpm verify:e2e does).
export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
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
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      PORT: String(PORT),
      APP_URL: ORIGIN,
      DATABASE_URL: 'postgres://uriage_app:uriage_app_dev@127.0.0.1:5432/uriage',
      LOG_LEVEL: 'warn',
    },
  },
});
