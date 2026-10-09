import { describe, expect, it } from 'vitest';
import { compareMigrationState } from '@/server/db/migration-status';

const shipped = { count: 5, latest: 5000 };

describe('compareMigrationState (what /api/ready reports)', () => {
  it('is current only when count and latest migration both match this build', () => {
    expect(compareMigrationState(shipped, { count: 5, latest: 5000 })).toBe('current');
  });

  it('is pending when nothing has been applied yet', () => {
    expect(compareMigrationState(shipped, null)).toBe('pending');
    expect(compareMigrationState(shipped, { count: 0, latest: 0 })).toBe('pending');
  });

  it('is pending when the database is behind this build', () => {
    expect(compareMigrationState(shipped, { count: 3, latest: 3000 })).toBe('pending');
    expect(compareMigrationState(shipped, { count: 4, latest: 4000 })).toBe('pending');
  });

  it('is ahead when the database has migrations this build does not know (rolled back code)', () => {
    expect(compareMigrationState(shipped, { count: 6, latest: 6000 })).toBe('ahead');
    expect(compareMigrationState(shipped, { count: 5, latest: 5100 })).toBe('ahead');
  });

  it('treats a build with no migrations and an empty database as current', () => {
    expect(compareMigrationState({ count: 0, latest: 0 }, null)).toBe('current');
  });
});
