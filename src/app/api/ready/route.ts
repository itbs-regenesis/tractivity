import { getSql, pingDb } from '@/server/db/client';
import { migrationStatus } from '@/server/db/migration-status';

// Readiness: the app can serve traffic, meaning the database answers AND it has exactly the
// migrations this build ships. A deploy that forgot to migrate (or a rollback to older code on a
// newer schema) therefore reports not ready instead of failing on the first query.
export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const database = await pingDb();
  const migrations = database ? await migrationStatus(getSql()) : 'unknown';
  const ready = database && migrations === 'current';
  return Response.json(
    {
      status: ready ? 'ready' : 'not_ready',
      checks: {
        database: database ? 'ok' : 'unreachable',
        migrations,
      },
    },
    { status: ready ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
  );
}
