import { describe, expect, it } from 'vitest';
import { APP_CONNECTION } from '@/server/db/client';

// A query that never ends, or a transaction nobody closes, must not be able to hold the small
// connection pool of the app (D135). The limits are part of the connection, so they are checked here.
describe('the connection of the application role', () => {
  it('cancels long statements and rolls back forgotten transactions', () => {
    expect(APP_CONNECTION.statement_timeout).toBeGreaterThanOrEqual(10_000);
    expect(APP_CONNECTION.statement_timeout).toBeLessThanOrEqual(60_000);
    expect(APP_CONNECTION.idle_in_transaction_session_timeout).toBeGreaterThanOrEqual(10_000);
    expect(APP_CONNECTION.idle_in_transaction_session_timeout).toBeLessThanOrEqual(120_000);
  });

  it('names the connection so it can be found in pg_stat_activity', () => {
    expect(APP_CONNECTION.application_name).toBe('tractivity-app');
  });
});
