import { test as base, expect } from '@playwright/test';

/**
 * Every test fails on a console error, an uncaught page error, a CSP violation, or any request
 * to an origin other than the app's own. The last check is the "no external SaaS, works with
 * outbound internet blocked" rule from the Definition of Done: the app must never need a CDN,
 * font host, analytics endpoint or any other third party.
 */
export const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({ page, baseURL }, use) => {
      const problems: string[] = [];
      const ownOrigin = new URL(baseURL ?? 'http://127.0.0.1').origin;

      page.on('console', (message) => {
        if (message.type() === 'error') problems.push(`console: ${message.text()}`);
      });
      page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
      page.on('request', (request) => {
        const url = new URL(request.url());
        const local = url.protocol === 'data:' || url.protocol === 'blob:';
        if (!local && url.origin !== ownOrigin) {
          problems.push(`external request: ${request.method()} ${url.origin}${url.pathname}`);
        }
      });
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
      expect(problems, 'no console errors, CSP violations or external requests').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
