/**
 * A software authenticator for the tests: what a phone with a fingerprint reader does during the
 * two WebAuthn ceremonies, built with node:crypto and the CBOR helper of the server library. It
 * makes real attestation ("none" format) and assertion responses, so the server code under test
 * verifies real signatures and real challenges, not mocks.
 */
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { isoCBOR } from '@simplewebauthn/server/helpers';

const b64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64url');
const sha256 = (data: Uint8Array | string): Buffer => createHash('sha256').update(data).digest();

type CreationOptions = {
  challenge: string;
  rp: { id: string };
  user: { id: string };
};
type RequestOptions = { challenge: string; rpId?: string };

export type VirtualAuthenticator = ReturnType<typeof createVirtualAuthenticator>;

export function createVirtualAuthenticator(origin: string, rpID: string) {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  const credentialId = randomBytes(32);
  let counter = 0;
  let userHandle: string | null = null;

  // COSE_Key for ES256: {1: 2 (EC2), 3: -7 (ES256), -1: 1 (P-256), -2: x, -3: y}
  const cosePublicKey = isoCBOR.encode(
    new Map<number, number | Uint8Array>([
      [1, 2],
      [3, -7],
      [-1, 1],
      [-2, Buffer.from(jwk.x as string, 'base64url')],
      [-3, Buffer.from(jwk.y as string, 'base64url')],
    ]),
  );

  const clientData = (type: string, challenge: string, withOrigin = origin) =>
    Buffer.from(JSON.stringify({ type, challenge, origin: withOrigin, crossOrigin: false }));

  return {
    credentialId: b64(credentialId),
    /** Overrides the counter the next assertion reports. */
    setCounter: (value: number) => {
      counter = value;
    },

    /** The answer of navigator.credentials.create(). */
    register(options: CreationOptions, overrides: { origin?: string } = {}) {
      userHandle = options.user.id;
      const flags = Buffer.from([0x45]); // user present, user verified, attested data
      const signCount = Buffer.alloc(4);
      const credentialIdLength = Buffer.alloc(2);
      credentialIdLength.writeUInt16BE(credentialId.length);
      const authData = Buffer.concat([
        sha256(options.rp.id),
        flags,
        signCount,
        Buffer.alloc(16), // aaguid
        credentialIdLength,
        credentialId,
        Buffer.from(cosePublicKey),
      ]);
      const attestationObject = isoCBOR.encode(
        new Map<string, unknown>([
          ['fmt', 'none'],
          ['attStmt', new Map()],
          ['authData', authData],
        ]) as never,
      );
      return {
        id: b64(credentialId),
        rawId: b64(credentialId),
        type: 'public-key',
        authenticatorAttachment: 'platform',
        clientExtensionResults: {},
        response: {
          clientDataJSON: b64(
            clientData('webauthn.create', options.challenge, overrides.origin ?? origin),
          ),
          attestationObject: b64(attestationObject),
          transports: ['internal'],
        },
      };
    },

    /** The answer of navigator.credentials.get(): a signature over the data and the challenge. */
    assert(options: RequestOptions, overrides: { userVerified?: boolean; origin?: string } = {}) {
      counter += 1;
      const flags = Buffer.from([overrides.userVerified === false ? 0x01 : 0x05]);
      const signCount = Buffer.alloc(4);
      signCount.writeUInt32BE(counter);
      const authenticatorData = Buffer.concat([sha256(options.rpId ?? rpID), flags, signCount]);
      const data = clientData('webauthn.get', options.challenge, overrides.origin ?? origin);
      const signature = sign('sha256', Buffer.concat([authenticatorData, sha256(data)]), {
        key: privateKey,
        dsaEncoding: 'der',
      });
      return {
        id: b64(credentialId),
        rawId: b64(credentialId),
        type: 'public-key',
        authenticatorAttachment: 'platform',
        clientExtensionResults: {},
        response: {
          clientDataJSON: b64(data),
          authenticatorData: b64(authenticatorData),
          signature: b64(signature),
          ...(userHandle && { userHandle }),
        },
      };
    },
  };
}
