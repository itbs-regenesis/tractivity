/**
 * Push notifications (D147): the settings of one person and the address a browser hands over.
 */
import { z } from 'zod';
import { NOTIFICATION_KINDS } from '@/domain/notifications';

/** Why push cannot work, when it cannot (see src/server/push-keys.ts). */
export const PUSH_REASONS = [
  'NO_KEYS',
  'ONE_KEY_MISSING',
  'BAD_PUBLIC_KEY',
  'BAD_PRIVATE_KEY',
  'KEYS_DO_NOT_MATCH',
] as const;

/**
 * The truth about the server side: ON (keys are fine), OFF (no keys at all: never set up) or BROKEN
 * (keys are set but wrong). The job flag says whether the minute by minute check runs at all.
 */
export const pushStatusDto = z.object({
  state: z.enum(['ON', 'OFF', 'BROKEN']),
  reason: z.enum(PUSH_REASONS).nullable(),
  jobEnabled: z.boolean(),
});
export type PushStatusDto = z.infer<typeof pushStatusDto>;

export const notificationConfigDto = z.object({
  /** False when the server cannot send (no keys, or wrong keys): the card says exactly why. */
  configured: z.boolean(),
  status: pushStatusDto,
  publicKey: z.string().nullable(),
  /** The kinds this person's role may receive, and whether each one is on. */
  kinds: z.array(z.object({ kind: z.enum(NOTIFICATION_KINDS), enabled: z.boolean() })),
  /** How many of this person's devices are subscribed. */
  devices: z.number().int(),
});
export type NotificationConfigDto = z.infer<typeof notificationConfigDto>;

export const subscribeBody = z.object({
  endpoint: z
    .string()
    .max(1000)
    .refine((value) => /^https:\/\//.test(value), { message: 'endpoint must be https' }),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
});
export type SubscribeBody = z.infer<typeof subscribeBody>;

export const unsubscribeQuery = z.object({ endpoint: z.string().min(1).max(1000) });

export const preferencesBody = z.object({
  /** The kinds the person switched off. Unknown kinds are refused. */
  disabledKinds: z.array(z.enum(NOTIFICATION_KINDS)).max(20),
});
export type PreferencesBody = z.infer<typeof preferencesBody>;

/** Why a test did not arrive, in the words of what the server saw. */
export const TEST_REASONS = [
  'OK',
  'NO_DEVICES',
  'DEVICE_GONE',
  'KEYS_REFUSED',
  'BAD_REQUEST',
  'RATE_LIMITED',
  'PUSH_SERVICE_ERROR',
  'UNREACHABLE',
  'FAILED',
] as const;
export const testResultDto = z.object({
  /** Devices that accepted the message. */
  sent: z.number().int(),
  /** Devices the person has subscribed. */
  devices: z.number().int(),
  /** OK, or the first reason a device did not accept the message. */
  reason: z.enum(TEST_REASONS),
  /** The status code the push service answered with, when there was one. */
  status: z.number().int().nullable(),
  /** Devices removed because the browser has given them up (404 or 410). */
  removed: z.number().int(),
});
export type TestResultDto = z.infer<typeof testResultDto>;
