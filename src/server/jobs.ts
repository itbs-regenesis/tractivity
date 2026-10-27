import { getDb } from './db/client';
import { getLogger } from './logger';
import { runAnomalyJob } from './services/anomalies';

/** How often the anomaly check runs inside the server process (spec: a daily job plus on input). */
export const ANOMALY_JOB_INTERVAL_MS = 15 * 60 * 1000;

const holder = globalThis as unknown as { __uriageJobs?: ReturnType<typeof setInterval> };

async function tick(): Promise<void> {
  try {
    const result = await runAnomalyJob(getDb(), new Date());
    getLogger().info(result, 'anomaly job');
  } catch (error) {
    getLogger().error(
      { err: error instanceof Error ? error.message : String(error) },
      'anomaly job failed',
    );
  }
}

/**
 * Starts the periodic anomaly check once per server process. Every sale and every closing also
 * checks its own work day immediately; this job catches what only time can reveal (a day that
 * was never closed) and keeps the monthly outlier check fresh. It is safe to run any number of
 * times: findings carry a dedupe key.
 */
export function startJobs(): void {
  if (holder.__uriageJobs) return;
  const timer = setInterval(() => void tick(), ANOMALY_JOB_INTERVAL_MS);
  timer.unref();
  holder.__uriageJobs = timer;
  // the first run waits a minute so a restart does not compete with the first requests
  setTimeout(() => void tick(), 60_000).unref();
}
