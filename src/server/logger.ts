import pino, { type Logger } from 'pino';
import { getConfig } from './config';

/** Keys whose values must never reach a log line. */
export const REDACT_PATHS = [
  'password',
  'newPassword',
  'currentPassword',
  'token',
  'sessionToken',
  'authorization',
  'cookie',
  'endpoint',
  'p256dh',
  'auth',
  '*.password',
  '*.newPassword',
  '*.currentPassword',
  '*.token',
  '*.sessionToken',
  '*.authorization',
  '*.cookie',
  '*.endpoint',
  '*.p256dh',
  '*.auth',
  'req.headers.authorization',
  'req.headers.cookie',
];

export function createLogger(level: string, destination?: pino.DestinationStream): Logger {
  return pino(
    {
      level,
      base: { service: 'uriage-sales' },
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: { level: (label) => ({ level: label }) },
      redact: { paths: REDACT_PATHS, censor: '[redacted]' },
    },
    destination,
  );
}

let root: Logger | undefined;

export function getLogger(): Logger {
  root ??= createLogger(getConfig().LOG_LEVEL);
  return root;
}

/** Logger bound to one request so every line carries the same request id. */
export function requestLogger(requestId: string): Logger {
  return getLogger().child({ requestId });
}
