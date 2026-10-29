import { readFileSync } from 'node:fs';
import { z } from 'zod';

const postgresUrl = z
  .string()
  .min(1)
  .refine((value) => /^postgres(ql)?:\/\//.test(value), {
    message: 'must start with postgres:// or postgresql://',
  });

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_URL: z.url(),
  DATABASE_URL: postgresUrl,
  MIGRATOR_DATABASE_URL: postgresUrl.optional(),
  /** Seals TOTP secrets at rest. At least 32 characters; losing it means re-enrolling 2FA. */
  APP_SECRET: z.string().min(32, 'must be at least 32 characters'),
  /**
   * Who sets the client address header: cloudflare (Tunnel), caddy, or none. Per address limits and
   * the sign in lock use only the header that proxy is trusted for. Default none (D83).
   */
  TRUSTED_PROXY: z.enum(['cloudflare', 'caddy', 'none']).default('none'),
  /** Set to "off" to stop the in-process anomaly job (tests, one off scripts). */
  ANOMALY_JOB: z.enum(['on', 'off']).default('on'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type AppConfig = z.infer<typeof schema>;

export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'ConfigError';
  }
}

type Env = Record<string, string | undefined>;
type ReadFile = (path: string) => string;

const KEYS = Object.keys(schema.shape);

/**
 * Resolves one setting. A Docker secret is supported through the NAME_FILE convention:
 * if NAME_FILE is set, the value is read from that file and NAME is ignored.
 */
function resolveValue(env: Env, name: string, readFile: ReadFile): string | undefined {
  const filePath = env[`${name}_FILE`];
  if (filePath) {
    try {
      return readFile(filePath).trim();
    } catch {
      throw new ConfigError([`${name}_FILE points to a file that cannot be read`]);
    }
  }
  const value = env[name];
  return value === '' ? undefined : value;
}

/** Pure and testable. Messages name the setting but never echo its value. */
export function loadConfig(
  env: Env = process.env,
  readFile: ReadFile = (path) => readFileSync(path, 'utf8'),
): AppConfig {
  const raw: Record<string, string | undefined> = {};
  for (const key of KEYS) raw[key] = resolveValue(env, key, readFile);

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new ConfigError(
      parsed.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`),
    );
  }
  return parsed.data;
}

let cached: AppConfig | undefined;

/** Lazy and memoized so `next build` does not need runtime secrets. */
export function getConfig(): AppConfig {
  cached ??= loadConfig();
  return cached;
}
