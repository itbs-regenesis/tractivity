import { pingDb } from '@/server/db/client';

// Readiness: the app can serve traffic. The migrations-current check arrives in Phase 1,
// when the migrations table exists; until then it is reported as "not_checked".
export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const database = await pingDb();
  return Response.json(
    {
      status: database ? 'ready' : 'not_ready',
      checks: {
        database: database ? 'ok' : 'unreachable',
        migrations: 'not_checked',
      },
    },
    { status: database ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
  );
}
