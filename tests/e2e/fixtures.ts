import { test as base, expect } from '@playwright/test';

/**
 * Every test fails on a console error, an uncaught page error or a CSP violation, so a blocked
 * script or style cannot slip through as "the page still looks fine".
 */
export const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') problems.push(`console: ${message.text()}`);
      });
      page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
      await page.exposeFunction('reportCspViolation', (detail: string) => {
        problems.push(`CSP violation: ${detail}`);
      });
      await page.addInitScript(() => {
        document.addEventListener('securitypolicyviolation', (event) => {
          (
            window as unknown as { reportCspViolation: (detail: string) => void }
          ).reportCspViolation(`${event.violatedDirective} ${event.blockedURI}`);
        });
      });
      await use(problems);
      expect(problems, 'no console errors or CSP violations').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
