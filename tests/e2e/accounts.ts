export type Project = 'mobile' | 'desktop';

export const projectOf = (name: string): Project => (name === 'mobile' ? 'mobile' : 'desktop');

export const E2E_PASSWORD = 'Kopi-Susu-E2E-2026';
export const E2E_NEW_PASSWORD = 'Teh-Tarik-E2E-2027';

/**
 * Every Playwright project (phone, desktop) has its own accounts, regions and outlets, so the two
 * run at the same time on one database without touching each other. A DA works one outlet per day
 * and an outlet has one DA per day, so each DA below also has an outlet pair of their own.
 */
export function accountsFor(project: Project) {
  return {
    /** Runs the whole work day: open, sell, cancel, close. Tests using it run one after another. */
    baFlow: `e2e-ba-flow-${project}`,
    /** Sells while offline and sends the same sale twice. */
    baOffline: `e2e-ba-offline-${project}`,
    /** Opens the DA screens with no signal and records two sales (the offline shell, D155). */
    baShell: `e2e-ba-shell-${project}`,
    /** Has not started a day: read only screens, layouts, accessibility and role checks. */
    baView: `e2e-ba-view-${project}`,
    /** Starts with a temporary password that must be changed. */
    baForced: `e2e-ba-forced-${project}`,
    /** Used to type wrong passwords until the account locks. */
    baLock: `e2e-ba-lock-${project}`,
    /** Records sales that the dashboard must show live. */
    baLive: `e2e-ba-live-${project}`,
    /** Stays on the opening count screens, which only exist before the day starts. */
    baCount: `e2e-ba-count-${project}`,
    /** Starts the day with a mix of 0 and other numbers. */
    baZeroMix: `e2e-ba-zeromix-${project}`,
    /** Starts the day with every product at 0, typed one by one, then closes at 0. */
    baZeroAll: `e2e-ba-zeroall-${project}`,
    /** Signs in through the form; its sign out, queue and expired session dialogs are tested. */
    baQueue: `e2e-ba-queue-${project}`,
    /** Gets switched off from the Pengguna page. */
    baDeact: `e2e-ba-deact-${project}`,
    /** Records the customer of a sale and Data Traffic (field data). */
    baField: `e2e-ba-field-${project}`,
    /** Taps competitor tags on the Data Traffic screen. */
    baTags: `e2e-ba-tags-${project}`,
    /** Chooses a work shift when opening the day, then writes the two Data Traffic notes. */
    baShift: `e2e-ba-shift-${project}`,
    /** Is marked as having today off, to read the day off screens (R7). */
    baOff: `e2e-ba-off-${project}`,
    /** Dashboards, injected session. */
    manager: `e2e-mgr-${project}`,
    /** The administrator: everything a Manager does, plus the system pages and any password. */
    superadmin: `e2e-super-${project}`,
    spv: `e2e-spv-${project}`,
    /** Signs in with the username and password, typed into the real form. */
    managerLogin: `e2e-mgr-login-${project}`,
    /** Gets a new temporary password, to try the hand over text. */
    baHandover: `e2e-ba-handover-${project}`,
  };
}
export type AccountKey = keyof ReturnType<typeof accountsFor>;
