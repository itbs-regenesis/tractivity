import { runtimeStats } from '@/server/runtime-stats';

// Liveness: the process is up and can answer. Deliberately does not touch the database.
export const dynamic = 'force-dynamic';

export function GET(): Response {
  return Response.json(
    {
      status: 'ok',
      version: process.env.NEXT_PUBLIC_APP_VERSION ?? 'dev',
      uptimeSeconds: Math.round(process.uptime()),
      // memory and event loop delay, only when asked for in the server's environment (load tests)
      ...(process.env.RUNTIME_STATS === 'on' && { runtime: runtimeStats() }),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
