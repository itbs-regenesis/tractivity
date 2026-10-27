// Runs once when the Node.js server starts. Fails fast on bad configuration so a broken
// deployment never reaches "healthy" with missing settings.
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
  if (config.ANOMALY_JOB === 'on') {
    const { startJobs } = await import('./server/jobs');
    startJobs();
  }
}
