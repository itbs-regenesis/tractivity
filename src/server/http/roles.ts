import type { UserRole } from '@/domain/enums';

/** Who may call an endpoint, by role. Used by the route declarations and read by the tests. */
export const MANAGER_ONLY = ['MANAGER'] as const satisfies readonly UserRole[];
/** Manager and SPV: everyone who sees the dashboard. */
export const STAFF = ['MANAGER', 'SPV'] as const satisfies readonly UserRole[];
export const BA_ONLY = ['BA'] as const satisfies readonly UserRole[];
/** BA and Manager: the people who may change work data. */
export const BA_OR_MANAGER = ['BA', 'MANAGER'] as const satisfies readonly UserRole[];
export const ANY_ROLE = ['MANAGER', 'SPV', 'BA'] as const satisfies readonly UserRole[];
