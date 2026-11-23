import { getDb } from './db/client';
import { getLogger } from './logger';
import {
  createWebPushSender,
  pushStatus,
  runNotificationJob,
  type Sender,
} from './services/notifications';

/** How often the server checks what is due (reminders are due inside a ten minute window). */
export const NOTIFY_JOB_INTERVAL_MS = 60 * 1000;

const holder = globalThis as unknown as {
  __tractivityNotify?: ReturnType<typeof setInterval>;
  __tractivityNotifyState?: NotifyJobState;
};

/** What the job did last, for the Superadmin page: a job that never runs must be visible. */
export type NotifyJobState = {
  startedAt: string | null;
  lastRunAt: string | null;
  lastSent: number;
  lastError: string | null;
};

export function notifyJobState(): NotifyJobState {
  holder.__tractivityNotifyState ??= {
    startedAt: null,
    lastRunAt: null,
    lastSent: 0,
    lastError: null,
  };
  return holder.__tractivityNotifyState;
}

let sender: Sender | null | undefined;

async function tick(): Promise<void> {
  try {
    // made once; stays null (and the job does nothing) while the VAPID keys are not set
    sender ??= await createWebPushSender();
    const state = notifyJobState();
    if (!sender) {
      // not an error to repeat every minute: say it once, and the Superadmin page shows the reason
      const status = pushStatus();
      if (state.lastError !== status.reason) {
        getLogger().warn({ reason: status.reason }, 'notification job idle: push is not set up');
      }
      state.lastRunAt = new Date().toISOString();
      state.lastError = status.reason;
      return;
    }
    const result = await runNotificationJob(getDb(), new Date(), sender);
    const total = Object.values(result).reduce((a, b) => a + b, 0);
    state.lastRunAt = new Date().toISOString();
    state.lastSent = total;
    state.lastError = null;
    if (total > 0) getLogger().info(result, 'notification job');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    notifyJobState().lastError = message;
    getLogger().error({ err: message }, 'notification job failed');
  }
}

/** Starts the minute by minute notification check once per server process. */
export function startNotifyJob(): void {
  if (holder.__tractivityNotify) return;
  const timer = setInterval(() => void tick(), NOTIFY_JOB_INTERVAL_MS);
  timer.unref();
  holder.__tractivityNotify = timer;
  notifyJobState().startedAt = new Date().toISOString();
  setTimeout(() => void tick(), 90_000).unref();
}
