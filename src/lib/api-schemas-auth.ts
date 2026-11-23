/** API contracts for the fingerprint and face sign in (passkeys, R3.2). */
import { z } from 'zod';
import { iso, uuid } from './api-schemas';

export const passkeyDto = z.object({
  id: uuid(),
  deviceLabel: z.string(),
  deviceType: z.string(),
  transports: z.array(z.string()),
  createdAt: iso(),
  lastUsedAt: iso().nullable(),
});
export type PasskeyDto = z.infer<typeof passkeyDto>;

/** What the browser hands to or takes from the WebAuthn API: JSON the server library validates itself. */
export const webauthnJson = z.record(z.string(), z.unknown());

export const passkeyRegisterBody = z.object({
  response: webauthnJson,
  label: z.string().trim().min(2).max(60),
});
export const passkeyLoginBody = z.object({ response: webauthnJson });
export const revokePasskeysBody = z.object({ reason: z.string().trim().min(3).max(300) });
export const revokedCountDto = z.object({ revoked: z.number().int() });
