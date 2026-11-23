/**
 * Browser side of the fingerprint and face sign in (R3.2). Thin wrappers around
 * @simplewebauthn/browser and the passkey endpoints. Nothing here runs unless the person taps the
 * button, and the password sign in never depends on it.
 */
import {
  browserSupportsWebAuthn,
  platformAuthenticatorIsAvailable,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser';
import { api } from './api-client';
import type { MeDto } from './api-schemas';
import type { PasskeyDto } from './api-schemas-auth';

type Options = Record<string, unknown>;

/** The browser can do WebAuthn and this device has a fingerprint, face or screen lock to check with. */
export async function passkeysAvailable(): Promise<boolean> {
  try {
    return browserSupportsWebAuthn() && (await platformAuthenticatorIsAvailable());
  } catch {
    return false;
  }
}

/** True when the person closed or refused the system dialog, which is not an error worth a red message. */
export function wasCancelled(error: unknown): boolean {
  const name = (error as { name?: string } | null)?.name;
  return name === 'NotAllowedError' || name === 'AbortError';
}

/** Signs in with the device. Throws when the check fails; the caller shows the message. */
export async function signInWithPasskey(): Promise<MeDto> {
  const options = await api<Options>('POST', '/auth/passkeys/login/options');
  const response = await startAuthentication({
    optionsJSON: options as unknown as Parameters<typeof startAuthentication>[0]['optionsJSON'],
  });
  return api<MeDto>('POST', '/auth/passkeys/login', { body: { response } });
}

/** Registers this device for the signed in person. */
export async function registerThisDevice(label: string): Promise<PasskeyDto> {
  const options = await api<Options>('POST', '/auth/passkeys/register/options');
  const response = await startRegistration({
    optionsJSON: options as unknown as Parameters<typeof startRegistration>[0]['optionsJSON'],
  });
  return api<PasskeyDto>('POST', '/auth/passkeys/register', { body: { response, label } });
}
