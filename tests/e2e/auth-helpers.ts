import { randomUUID } from 'node:crypto';
import type { APIRequestContext, BrowserContext, Page, TestInfo } from '@playwright/test';
import { totpAt } from '../../src/server/auth/totp';
import { DUMMY_TOTP_SECRET } from '../../src/server/seed/dummy';
import { type AccountKey, accountsFor, projectOf } from './accounts';
import { ORIGIN } from './env';

/** The account name for this Playwright project (phone or desktop). */
export function accountFor(testInfo: TestInfo, key: AccountKey): string {
  return accountsFor(projectOf(testInfo.project.name))[key];
}

/** A signed in session made by global setup, put in the browser as the app's own cookie. */
export async function signInAs(context: BrowserContext, username: string): Promise<void> {
  const sessions = JSON.parse(process.env.E2E_SESSIONS ?? '{}') as Record<string, string>;
  const token = sessions[username];
  if (!token) throw new Error(`no ready made session for ${username}`);
  await context.addCookies([{ name: 'tractivity_session', value: token, url: ORIGIN }]);
}

/** Starts a test already signed in as one of this project's accounts. */
export async function startAs(page: Page, testInfo: TestInfo, key: AccountKey): Promise<string> {
  const username = accountFor(testInfo, key);
  await signInAs(page.context(), username);
  return username;
}

/** The six digit code the authenticator app would show right now for the demo staff accounts. */
export const currentCode = (stepsAhead = 0): string =>
  totpAt(DUMMY_TOTP_SECRET, Date.now() + stepsAhead * 30_000);

const writeHeaders = { origin: ORIGIN, 'x-requested-with': 'tractivity' };

/**
 * Starts the BA's work day through the API (the UI path has its own test): counts every product
 * as `qty` at the BA's first outlet. Returns what the day was opened with.
 */
export async function openDayViaApi(
  request: APIRequestContext,
  qty = 6,
): Promise<{ shiftId: string; outletName: string; productIds: string[] }> {
  const today = (await (await request.get('/api/v1/today')).json()) as {
    outlets: Array<{ id: string; name: string }>;
    catalogue: Array<{ id: string }>;
  };
  const outlet = today.outlets[0];
  if (!outlet) throw new Error('the BA has no outlet');
  const response = await request.post('/api/v1/shifts/open', {
    headers: writeHeaders,
    data: {
      clientUuid: randomUUID(),
      outletId: outlet.id,
      counts: today.catalogue.map((p) => ({ productId: p.id, qty })),
    },
  });
  if (!response.ok())
    throw new Error(`open day failed: ${response.status()} ${await response.text()}`);
  const shift = (await response.json()) as { id: string };
  return {
    shiftId: shift.id,
    outletName: outlet.name,
    productIds: today.catalogue.map((p) => p.id),
  };
}

/** Opens the day unless it is open already; tolerates another test opening it at the same moment. */
export async function ensureDayOpen(request: APIRequestContext): Promise<void> {
  const isOpen = async () => {
    const today = (await (await request.get('/api/v1/today')).json()) as { shift: unknown };
    return today.shift !== null;
  };
  if (await isOpen()) return;
  try {
    await openDayViaApi(request);
  } catch (error) {
    if (!(await isOpen())) throw error;
  }
}
