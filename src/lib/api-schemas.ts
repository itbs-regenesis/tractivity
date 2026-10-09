/**
 * API contracts: the single source of truth for request and response shapes (section 7). The
 * server validates with these, the OpenAPI document is generated from them, and the browser
 * imports only the inferred types from here.
 */
import { z } from 'zod';
import { USER_ROLES } from '@/domain/enums';

const iso = () => z.iso.datetime();
const id = () => z.uuid();

// ---- shared
export const idParams = z.object({ id: id() });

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

// ---- auth
export const loginBody = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(128),
});
export const changePasswordBody = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(1).max(128),
});

export const meDto = z.object({
  id: id(),
  username: z.string(),
  fullName: z.string(),
  role: z.enum(USER_ROLES),
  mustChangePassword: z.boolean(),
});
export type MeDto = z.infer<typeof meDto>;

export const sessionDto = z.object({
  id: id(),
  userAgent: z.string().nullable(),
  ip: z.string().nullable(),
  createdAt: iso(),
  lastSeenAt: iso(),
  current: z.boolean(),
});
export type SessionDto = z.infer<typeof sessionDto>;

export const okDto = z.object({ ok: z.literal(true) });

// ---- outlets
export const outletDto = z.object({
  id: id(),
  code: z.string(),
  name: z.string(),
  city: z.string(),
  address: z.string().nullable(),
  isActive: z.boolean(),
  stockInitialized: z.boolean(),
  /** Only for BA: when this user last chose the outlet, for "recent first" ordering. */
  lastUsedAt: iso().nullable(),
});
export type OutletDto = z.infer<typeof outletDto>;

export const outletListQuery = pageQuery.extend({
  includeInactive: z.enum(['true', 'false']).default('false'),
});
export const createOutletBody = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9-]{1,19}$/),
  name: z.string().trim().min(1).max(120),
  city: z.string().trim().min(1).max(80),
  address: z.string().trim().max(300).nullish(),
});
export const updateOutletBody = z
  .object({
    name: z.string().trim().min(1).max(120),
    city: z.string().trim().min(1).max(80),
    address: z.string().trim().max(300).nullable(),
    isActive: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'empty');

export const selectOutletBody = z.object({ outletId: id() });
export const activeOutletDto = z.object({
  outlet: outletDto.nullable(),
  since: iso().nullable(),
});

// ---- products
export const productDto = z.object({
  id: id(),
  skuCode: z.string(),
  name: z.string(),
  category: z.string(),
  variantSize: z.string().nullable(),
  barcode: z.string().nullable(),
  basePrice: z.number().int(),
  imageUrl: z.string().nullable(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
});
export type ProductDto = z.infer<typeof productDto>;

export const productListQuery = pageQuery.extend({
  active: z.enum(['true', 'false']).optional(),
});
const productFields = {
  name: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(60),
  variantSize: z.string().trim().max(30).nullable(),
  barcode: z
    .string()
    .trim()
    .regex(/^\d{8,14}$/)
    .nullable(),
  basePrice: z.number().int().min(0).max(999_999_999),
  imageUrl: z.string().trim().max(500).nullable(),
  isActive: z.boolean(),
  sortOrder: z.number().int().min(0).max(999_999),
};
export const createProductBody = z.object({
  skuCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9._-]{1,39}$/),
  name: productFields.name,
  category: productFields.category,
  basePrice: productFields.basePrice,
  variantSize: productFields.variantSize.optional(),
  barcode: productFields.barcode.optional(),
  imageUrl: productFields.imageUrl.optional(),
  isActive: productFields.isActive.optional(),
  sortOrder: productFields.sortOrder.optional(),
});
export const updateProductBody = z
  .object(productFields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'empty');

export const importBody = z.object({
  csv: z.string().min(1).max(1_000_000),
  dryRun: z.boolean(),
});
export const importResultDto = z.object({
  dryRun: z.boolean(),
  /** False when any row has an issue; then nothing was (or would be) written. */
  ok: z.boolean(),
  created: z.number().int(),
  updated: z.number().int(),
  unchanged: z.number().int(),
  issues: z.array(
    z.object({
      line: z.number().int(),
      field: z.string(),
      code: z.string(),
      value: z.string().optional(),
    }),
  ),
});
export type ImportResultDto = z.infer<typeof importResultDto>;

// ---- users (spv)
export const userDto = z.object({
  id: id(),
  username: z.string(),
  fullName: z.string(),
  phone: z.string().nullable(),
  role: z.enum(USER_ROLES),
  isActive: z.boolean(),
  mustChangePassword: z.boolean(),
  lastLoginAt: iso().nullable(),
  createdAt: iso(),
});
export type UserDto = z.infer<typeof userDto>;

export const createUserBody = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{3,32}$/),
  fullName: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(30).nullish(),
  role: z.enum(USER_ROLES),
});
export const updateUserBody = z
  .object({
    fullName: z.string().trim().min(1).max(120),
    phone: z.string().trim().max(30).nullable(),
    isActive: z.boolean(),
    role: z.enum(USER_ROLES),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'empty');
/** Returned once, when an account is created or its password is reset. */
export const credentialDto = z.object({
  user: userDto,
  temporaryPassword: z.string(),
});
export type CredentialDto = z.infer<typeof credentialDto>;

// ---- outlet prices (spv)
export const priceDto = z.object({
  id: id(),
  outletId: id(),
  productId: id(),
  price: z.number().int(),
  validFrom: iso(),
  validTo: iso().nullable(),
});
export type PriceDto = z.infer<typeof priceDto>;

export const priceListQuery = pageQuery.extend({
  outletId: id().optional(),
  productId: id().optional(),
});
export const createPriceBody = z.object({
  outletId: id(),
  productId: id(),
  price: z.number().int().min(0).max(999_999_999),
  validFrom: iso(),
  validTo: iso().nullable().optional(),
});
export const updatePriceBody = z.object({ validTo: iso().nullable() });
