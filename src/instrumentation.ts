// Runs once when the Node.js server starts. Fails fast on bad configuration so a broken
// deployment never reaches "healthy" with missing settings.
/**
 * Every error thrown while rendering a page lands here, with the same request id that the person
 * sees on the error screen (the digest). The screen never shows the stack, the log keeps it.
 */
export async function onRequestError(
  error: unknown,
  request: { path: string; method: string; headers: Record<string, string | string[] | undefined> },
  context: { routePath: string; routeType: string },
): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { getLogger } = await import('./server/logger');
  const failure = error as { message?: string; stack?: string; digest?: string };
  const header = request.headers['x-request-id'];
  getLogger().error(
    {
      requestId: Array.isArray(header) ? header[0] : header,
      digest: failure.digest,
      path: request.path,
      method: request.method,
      route: context.routePath,
      routeType: context.routeType,
      message: failure.message,
      stack: failure.stack,
    },
    'page render failed',
  );
}

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  if (process.env.NEXT_PHASE === 'phase-production-build') return;

  const { getConfig } = await import('./server/config');
  const { getLogger } = await import('./server/logger');
  const config = getConfig();
  getLogger().info(
    { env: config.NODE_ENV, version: process.env.NEXT_PUBLIC_APP_VERSION ?? 'dev' },
    'server started',
  );
  const { installGracefulExit } = await import('./server/shutdown');
  installGracefulExit();
  if (process.env.RUNTIME_STATS === 'on') {
    const { startRuntimeStats } = await import('./server/runtime-stats');
    startRuntimeStats();
  }
  if (config.NOTIFY_JOB === 'on') {
    const { startNotifyJob } = await import('./server/notify-job');
    startNotifyJob();
  }
  if (config.ANOMALY_JOB === 'on') {
    const { startJobs } = await import('./server/jobs');
    startJobs();
  }
}
