/**
 * Push notifications (D147): the settings of one person and the address a browser hands over.
 */
import { z } from 'zod';
import { NOTIFICATION_KINDS } from '@/domain/notifications';

export const notificationConfigDto = z.object({
  /** False when the server has no VAPID keys: nothing can be sent and the card says so. */
  configured: z.boolean(),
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

export const testResultDto = z.object({ sent: z.number().int() });
export type TestResultDto = z.infer<typeof testResultDto>;
