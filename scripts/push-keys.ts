/**
 * Makes the VAPID key pair that Web Push needs (D147) and prints the lines to put in .env.
 *   pnpm push:keys
 * Keep the private key as secret as APP_SECRET. Changing the pair later makes every device
 * subscribe again (people see the "Aktifkan" prompt once more); nothing else is lost.
 */
import { generateVAPIDKeys } from 'web-push';

const keys = generateVAPIDKeys();
process.stdout.write(
  [
    'Add these lines to .env (the private key is a secret, never commit it):',
    '',
    `VAPID_PUBLIC_KEY=${keys.publicKey}`,
    `VAPID_PRIVATE_KEY=${keys.privateKey}`,
    '',
  ].join('\n'),
);
