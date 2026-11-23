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

      // The browser logs every non-2xx response as a console error. Expected client errors (a wrong
      // password is a 401, a bad price a 422) and the offline test are fine; a 5xx is never fine.
      const expectedNoise =
        /Failed to load resource: the server responded with a status of (400|401|403|404|409|422|429)\b|net::ERR_INTERNET_DISCONNECTED|net::ERR_NETWORK_CHANGED/;
      page.on('console', (message) => {
        if (message.type() !== 'error' || expectedNoise.test(message.text())) return;
        problems.push(`console: ${message.text()}`);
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

/**
 * While the signal is off, a request the service worker could not answer is logged by the browser
 * as `net::ERR_FAILED`. That is the point of an offline test, so it is not a problem there; every
 * other console error still is. Call it at the end of a test that switches the signal off.
 */
export function allowOfflineNoise(problems: string[]): void {
  const kept = problems.filter((p) => !/Failed to load resource: net::ERR_FAILED/.test(p));
  problems.splice(0, problems.length, ...kept);
}
