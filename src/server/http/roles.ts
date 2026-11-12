import type { UserRole } from '@/domain/enums';

/** Who may call an endpoint, by role. Used by the route declarations and read by the tests. */
/** The Superadmin does everything a Manager does (D125), so every Manager route lists both. */
export const MANAGER_ONLY = ['MANAGER', 'SUPERADMIN'] as const satisfies readonly UserRole[];
/** Manager, SPV and Superadmin: everyone who sees the dashboard. */
export const STAFF = ['MANAGER', 'SPV', 'SUPERADMIN'] as const satisfies readonly UserRole[];
export const BA_ONLY = ['BA'] as const satisfies readonly UserRole[];
/** BA and Manager: the people who may change work data. */
export const BA_OR_MANAGER = ['BA', 'MANAGER', 'SUPERADMIN'] as const satisfies readonly UserRole[];
export const ANY_ROLE = [
  'MANAGER',
  'SPV',
  'BA',
  'SUPERADMIN',
] as const satisfies readonly UserRole[];
/** What only the Superadmin may do: passwords of anyone, sessions, the database, the system. */
export const SUPERADMIN_ONLY = ['SUPERADMIN'] as const satisfies readonly UserRole[];
