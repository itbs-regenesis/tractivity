/**
 * API contracts for sign in, accounts, master data, settings and the audit log. The server
 * validates with these, the OpenAPI document is generated from them, and the browser imports only
 * the inferred types. Work, KPI, dashboard and Guardian contracts live in the sibling files.
 */
import { z } from 'zod';
import { PRODUCT_CHANNELS, USER_ROLES } from '@/domain/enums';
import { isValidUsername } from '@/domain/username';

export const iso = () => z.iso.datetime();
export const uuid = () => z.uuid();
/**
 * 'YYYY-MM-DD', a real calendar day in the years 2000 to 2099. The pattern says so (it ends up in
 * the OpenAPI document) and the check refuses a day that does not exist such as 2026-02-30. A date
 * like 0000-00-00 used to pass the pattern and fail later inside the database as a server error.
 */
export const dateText = () =>
  z
    .string()
    .regex(/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/)
    .refine((text) => {
      const [year, month, day] = text.split('-').map(Number) as [number, number, number];
      const date = new Date(Date.UTC(year, month - 1, day));
      return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
    }, 'not a real date');
/** 'YYYY-MM', years 2000 to 2099 */
export const monthText = () => z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);

// ---- shared
export const idParams = z.object({ id: uuid() });

export const pageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().max(500).optional(),
  q: z.string().trim().max(100).optional(),
});

export const page = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), nextCursor: z.string().nullable() });

export const errorBody = z.object({
  code: z.string(),
  message: z.string(),
  details: z.record(z.string(), z.unknown()),
  requestId: z.string(),
});

export const okDto = z.object({ ok: z.literal(true) });

// ---- auth
export const loginBody = z.object({
  username: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(128),
});
export const changePasswordBody = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(1).max(128),
});

export const meDto = z.object({
  id: uuid(),
  username: z.string(),
  fullName: z.string(),
  role: z.enum(USER_ROLES),
  mustChangePassword: z.boolean(),
});
export type MeDto = z.infer<typeof meDto>;

export const sessionDto = z.object({
  id: uuid(),
  userAgent: z.string().nullable(),
  ip: z.string().nullable(),
  createdAt: iso(),
  lastSeenAt: iso(),
  current: z.boolean(),
});
export type SessionDto = z.infer<typeof sessionDto>;

// ---- users
const username = z
  .string()
  .trim()
  .toLowerCase()
  .refine(isValidUsername, { message: 'bad_username' });
const email = z.string().trim().toLowerCase().email().max(254);

export const userDto = z.object({
  id: uuid(),
  username: z.string(),
  email: z.string().nullable(),
  fullName: z.string(),
  phone: z.string().nullable(),
  role: z.enum(USER_ROLES),
  isActive: z.boolean(),
  mustChangePassword: z.boolean(),
  regionId: uuid().nullable(),
  regionName: z.string().nullable(),
  lastLoginAt: iso().nullable(),
  createdAt: iso(),
  isDummy: z.boolean(),
  /** For a DA: how many stores are assigned as work places (D167); null for other roles. */
  workplaceCount: z.number().int().nullable(),
});
export type UserDto = z.infer<typeof userDto>;

/** The stores a DA may work at (D167). ASSIGNED: chosen one by one; REGION: no store chosen yet, the stores of the main region are used; NONE: nowhere. */
export const workplacesDto = z.object({
  baId: uuid(),
  source: z.enum(['ASSIGNED', 'REGION', 'NONE']),
  outlets: z.array(
    z.object({
      outletId: uuid(),
      outletName: z.string(),
      guardianName: z.string(),
      city: z.string(),
      regionName: z.string(),
    }),
  ),
});
export type WorkplacesDto = z.infer<typeof workplacesDto>;
export const workplacesBody = z.object({ outletIds: z.array(uuid()).max(300) });

export const userListQuery = pageQuery.extend({
  role: z.enum(USER_ROLES).optional(),
  regionId: uuid().optional(),
});

export const createUserBody = z.object({
  username,
  fullName: z.string().trim().min(2).max(100),
  email: email.nullish(),
  phone: z.string().trim().max(30).nullish(),
  role: z.enum(USER_ROLES),
  /** The main region of a DA, for reports (optional since D167; the work places are assigned separately). */
  regionId: uuid().nullish(),
});
export const updateUserBody = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  email: email.nullable().optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  isActive: z.boolean().optional(),
  role: z.enum(USER_ROLES).optional(),
  regionId: uuid().nullable().optional(),
});
/** The Superadmin changes the sign in name of an account; the reason is kept in the audit log (R12). */
export const changeUsernameBody = z.object({
  username,
  reason: z.string().trim().min(3).max(300),
});
export const credentialDto = z.object({ user: userDto, temporaryPassword: z.string() });
export type CredentialDto = z.infer<typeof credentialDto>;

// ---- regions and outlets
export const regionDto = z.object({
  id: uuid(),
  name: z.string(),
  isActive: z.boolean(),
  outletCount: z.number().int(),
  baCount: z.number().int(),
  isDummy: z.boolean(),
});
export type RegionDto = z.infer<typeof regionDto>;
export const regionBody = z.object({
  name: z.string().trim().min(2).max(80),
  isActive: z.boolean().optional(),
});

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const outletDto = z.object({
  id: uuid(),
  regionId: uuid(),
  regionName: z.string(),
  /** OUR name (Regenesis): what every Regenesis user reads. */
  name: z.string(),
  /** The name Guardian uses: the key of the Guardian report import (D149). */
  guardianName: z.string(),
  city: z.string(),
  opensAt: z.string().nullable(),
  closesAt: z.string().nullable(),
  isActive: z.boolean(),
  isDummy: z.boolean(),
});
export type OutletDto = z.infer<typeof outletDto>;
export const outletListQuery = pageQuery.extend({
  regionId: uuid().optional(),
  includeInactive: z.enum(['true', 'false']).default('false'),
});
export const createOutletBody = z.object({
  regionId: uuid(),
  name: z.string().trim().min(2).max(120),
  /** Defaults to our name while the Guardian name is not known. */
  guardianName: z.string().trim().min(2).max(120).optional(),
  city: z.string().trim().min(2).max(80),
  opensAt: clock.nullish(),
  closesAt: clock.nullish(),
});
export const updateOutletBody = z.object({
  regionId: uuid().optional(),
  name: z.string().trim().min(2).max(120).optional(),
  /** Changing the Guardian name needs a reason: it is the key of the reconciliation. */
  guardianName: z.string().trim().min(2).max(120).optional(),
  reason: z.string().trim().min(3).max(300).optional(),
  city: z.string().trim().min(2).max(80).optional(),
  opensAt: clock.nullable().optional(),
  closesAt: clock.nullable().optional(),
  isActive: z.boolean().optional(),
});

// ---- products
export const productDto = z.object({
  id: uuid(),
  range: z.string(),
  /** OUR name (Regenesis): what every Regenesis user reads. */
  name: z.string(),
  /** The name Guardian uses: the key of the Guardian report import (D149). */
  guardianName: z.string(),
  channel: z.enum(PRODUCT_CHANNELS),
  rrpIdr: z.number().int().nullable(),
  barcodeEan: z.string().nullable(),
  serialUnique: z.boolean(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
});
export type ProductDto = z.infer<typeof productDto>;
/** What a DA sees when picking products: our name only, no Guardian name. */
export const catalogueItemDto = productDto.omit({ guardianName: true });
export type CatalogueItemDto = z.infer<typeof catalogueItemDto>;
export const productListQuery = pageQuery.extend({
  includeInactive: z.enum(['true', 'false']).default('false'),
  range: z.string().trim().max(60).optional(),
});
export const createProductBody = z.object({
  range: z.string().trim().min(1).max(60),
  name: z.string().trim().min(2).max(160),
  /** Defaults to our name while the Guardian name is not known. */
  guardianName: z.string().trim().min(2).max(160).optional(),
  channel: z.enum(PRODUCT_CHANNELS),
  rrpIdr: z.number().int().min(0).nullish(),
  barcodeEan: z
    .string()
    .trim()
    .regex(/^\d{13}$/)
    .nullish(),
});
export const updateProductBody = z.object({
  range: z.string().trim().min(1).max(60).optional(),
  name: z.string().trim().min(2).max(160).optional(),
  /** Changing the Guardian name needs a reason: it is the key of the reconciliation. */
  guardianName: z.string().trim().min(2).max(160).optional(),
  reason: z.string().trim().min(3).max(300).optional(),
  channel: z.enum(PRODUCT_CHANNELS).optional(),
  rrpIdr: z.number().int().min(0).nullable().optional(),
  barcodeEan: z
    .string()
    .trim()
    .regex(/^\d{13}$/)
    .nullable()
    .optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(100000).optional(),
});
export const rangesDto = z.object({ ranges: z.array(z.string()) });

// ---- CSV import of master data
export const csvImportBody = z.object({
  csv: z.string().min(1).max(1_000_000),
  /** Validate and report only; change nothing. */
  dryRun: z.boolean().default(false),
});
export const importIssueDto = z.object({
  line: z.number().int(),
  field: z.string(),
  code: z.string(),
});
export const importResultDto = z.object({
  created: z.number().int(),
  updated: z.number().int(),
  issues: z.array(importIssueDto),
  /** Temporary passwords of accounts created by the import (DA import only), shown once. */
  credentials: z.array(z.object({ username: z.string(), temporaryPassword: z.string() })),
});
export type ImportResultDto = z.infer<typeof importResultDto>;

// ---- settings and audit
export const settingsDto = z.record(z.string(), z.union([z.number(), z.string()]));
export type SettingsDto = z.infer<typeof settingsDto>;
export const updateSettingsBody = z.record(z.string(), z.union([z.number(), z.string()]));

export const auditEntryDto = z.object({
  id: uuid(),
  at: iso(),
  actorUserId: uuid().nullable(),
  actorName: z.string().nullable(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  before: z.unknown(),
  after: z.unknown(),
  reason: z.string().nullable(),
});
export type AuditEntryDto = z.infer<typeof auditEntryDto>;
export const auditQuery = pageQuery.extend({
  action: z.string().trim().max(80).optional(),
  entityType: z.string().trim().max(60).optional(),
});
