/**
 * How each role is named for a person (D150). The user facing term for the field role is DA,
 * short for Derma Advisor. The internal role code stays `BA` (database enum, API payloads, route
 * paths such as /ba, permission keys, cookie and storage keys, the offline queue schema): renaming
 * those would break live sessions and the offline queue on tablets for no benefit to the user, so a
 * rename of identifiers is a later and separate migration.
 */
import type { UserRole } from '@/domain/enums';

/** The short and the long form of the field role's name. */
export const DA_TERM = { short: 'DA', long: 'Derma Advisor' } as const;

/** The name of every role as a person reads it. */
export const ROLE_LABELS: Record<UserRole, string> = {
  SUPERADMIN: 'Superadmin',
  MANAGER: 'Manager',
  SPV: 'SPV',
  BA: DA_TERM.long,
};

/** The short name of every role, for narrow places such as a table column. */
export const ROLE_SHORT_LABELS: Record<UserRole, string> = {
  SUPERADMIN: 'Superadmin',
  MANAGER: 'Manager',
  SPV: 'SPV',
  BA: DA_TERM.short,
};
