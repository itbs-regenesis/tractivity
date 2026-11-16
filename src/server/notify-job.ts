import { getDb } from './db/client';
import { getLogger } from './logger';
import { createWebPushSender, runNotificationJob, type Sender } from './services/notifications';

/** How often the server checks what is due (reminders are due inside a ten minute window). */
export const NOTIFY_JOB_INTERVAL_MS = 60 * 1000;

const holder = globalThis as unknown as { __tractivityNotify?: ReturnType<typeof setInterval> };

let sender: Sender | null | undefined;

async function tick(): Promise<void> {
  try {
    // made once; stays null (and the job does nothing) while the VAPID keys are not set
    sender ??= await createWebPushSender();
    if (!sender) return;
    const result = await runNotificationJob(getDb(), new Date(), sender);
    const total = Object.values(result).reduce((a, b) => a + b, 0);
    if (total > 0) getLogger().info(result, 'notification job');
  } catch (error) {
    getLogger().error(
      { err: error instanceof Error ? error.message : String(error) },
      'notification job failed',
    );
  }
}

/** Starts the minute by minute notification check once per server process. */
export function startNotifyJob(): void {
  if (holder.__tractivityNotify) return;
  const timer = setInterval(() => void tick(), NOTIFY_JOB_INTERVAL_MS);
  timer.unref();
  holder.__tractivityNotify = timer;
  setTimeout(() => void tick(), 90_000).unref();
}
