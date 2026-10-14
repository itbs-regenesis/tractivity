import type { APIRequestContext, Page, TestInfo } from '@playwright/test';
import { expect } from '@playwright/test';

export const ORIGIN = 'http://127.0.0.1:3100';
export const DEMO_PASSWORD = 'Uriage-Demo-2026';
/** What a demo account's password becomes after its forced change in this run. */
export const NEW_PASSWORD = 'Sandi-Baru-E2E-26';

/**
 * Each Playwright project (phone, desktop) uses its own accounts, so the two can run at the same
 * time without one changing the other's password.
 */
export function accountsFor(projectName: string) {
  const mobile = projectName === 'mobile';
  return {
    ba: mobile ? 'ba01' : 'ba02',
    spv: mobile ? 'spv1' : 'spv2',
    /** Used by the UI sign in flow tests, which change its password. */
    flowBa: mobile ? 'ba03' : 'ba04',
    /** Used by the forced password change flow, which starts from the demo password. */
    freshBa: mobile ? 'ba05' : 'ba06',
    /** Used by the several devices test, which revokes sessions of this account. */
    devicesBa: mobile ? 'ba07' : 'ba08',
    /** Created by global setup for the sales flows; nothing else touches its outlet choice. */
    shopBa: mobile ? 'e2eba1' : 'e2eba2',
    /**
     * The requests flows get a fresh account per run: the active outlet belongs to the account,
     * and requests left pending by an earlier run would show up in its list.
     */
    requestBa: `e2er${process.env.E2E_RUN_ID ?? 'local'}${mobile ? 'm' : 'd'}`,
    /**
     * The targets and home flows add up everything a BA sold this month, and sales cannot be
     * deleted, so each run gets a fresh account (the run id is set by global setup).
     */
    homeBa: `e2eh${process.env.E2E_RUN_ID ?? 'local'}${mobile ? 'm' : 'd'}`,
  };
}

/** A different phone each time: sign in is throttled per address, and real devices differ. */
const headers = () => ({
  origin: ORIGIN,
  'x-requested-with': 'uriage-sales',
  'x-forwarded-for': `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
});

/**
 * Which password worked last for each account in this worker. A wrong guess is a failed sign in
 * and counts toward the throttle (5 per username), so the helpers remember instead of probing.
 */
const knownPassword = new Map<string, string>();

/**
 * Accounts whose forced password change global-setup already finished, so tests can share them
 * across parallel workers (finishing the change revokes the account's other sessions). The fresh
 * accounts are left on the demo password for the forced change flow itself.
 */
export const SETTLED_ACCOUNTS = ['mobile', 'desktop'].flatMap((project) => {
  const { freshBa, ...rest } = accountsFor(project);
  void freshBa;
  return Object.values(rest);
});

/**
 * Signs in through the API (fast) and finishes the forced password change if it is pending, so a
 * test starts from a normal signed in session. The cookie lands in the page's browser context.
 */
export async function signInViaApi(request: APIRequestContext, username: string): Promise<void> {
  const post = (password: string) =>
    request.post('/api/v1/auth/login', { headers: headers(), data: { username, password } });
  const first =
    knownPassword.get(username) ??
    (SETTLED_ACCOUNTS.includes(username) ? NEW_PASSWORD : DEMO_PASSWORD);
  const second = first === DEMO_PASSWORD ? NEW_PASSWORD : DEMO_PASSWORD;
  let used = first;
  let response = await post(first);
  if (response.status() === 401) {
    used = second;
    response = await post(second);
  }
  expect(response.status(), `sign in as ${username}`).toBe(200);
  knownPassword.set(username, used);
  const me = (await response.json()) as { mustChangePassword: boolean };
  if (me.mustChangePassword) {
    const changed = await request.post('/api/v1/auth/change-password', {
      headers: headers(),
      data: { currentPassword: DEMO_PASSWORD, newPassword: NEW_PASSWORD },
    });
    expect(changed.status()).toBe(200);
    knownPassword.set(username, NEW_PASSWORD);
  }
}

/** Chooses an outlet through the API, as a BA would on the picker. */
export async function chooseOutletViaApi(
  request: APIRequestContext,
  code = 'GRD-PIK',
): Promise<void> {
  const list = await request.get('/api/v1/outlets', { params: { q: code } });
  const { items } = (await list.json()) as { items: Array<{ id: string; code: string }> };
  const outlet = items.find((o) => o.code === code);
  expect(outlet, `outlet ${code} exists`).toBeDefined();
  const chosen = await request.put('/api/v1/me/outlet', {
    headers: headers(),
    data: { outletId: outlet?.id },
  });
  expect(chosen.status()).toBe(200);
}

/** Signs in for tests that start from a normal session (the real form is covered in auth.spec). */
export async function signInViaUi(page: Page, username: string): Promise<void> {
  await signInViaApi(page.request, username);
}

/** Starts a test already signed in as this project's BA (with an outlet chosen) or supervisor. */
export async function startAs(page: Page, testInfo: TestInfo, role: 'ba' | 'spv'): Promise<string> {
  const username = accountsFor(testInfo.project.name)[role];
  await signInViaApi(page.request, username);
  if (role === 'ba') await chooseOutletViaApi(page.request);
  return username;
}
