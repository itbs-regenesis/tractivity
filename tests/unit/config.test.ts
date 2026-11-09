import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '@/server/config';

const valid = {
  NODE_ENV: 'production',
  APP_URL: 'https://sales.example.test',
  DATABASE_URL: 'postgres://app:secret@db:5432/tractivity',
  APP_SECRET: 'a-test-secret-that-is-at-least-32-characters-long',
};

describe('loadConfig', () => {
  it('parses a valid environment and applies defaults', () => {
    const config = loadConfig(valid);
    expect(config.APP_URL).toBe('https://sales.example.test');
    expect(config.LOG_LEVEL).toBe('info');
    expect(config.MIGRATOR_DATABASE_URL).toBeUndefined();
  });

  it('fails fast and lists every problem', () => {
    try {
      loadConfig({ NODE_ENV: 'production' });
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      const problems = (error as ConfigError).problems.join('\n');
      expect(problems).toContain('APP_URL');
      expect(problems).toContain('DATABASE_URL');
    }
  });

  it('requires a long APP_SECRET and never echoes it', () => {
    expect(() => loadConfig({ ...valid, APP_SECRET: 'short' })).toThrow(ConfigError);
    expect(() => loadConfig({ ...valid, APP_SECRET: undefined })).toThrow(ConfigError);
    try {
      loadConfig({ ...valid, APP_SECRET: 'too-short-secret' });
    } catch (error) {
      expect((error as Error).message).not.toContain('too-short-secret');
    }
  });

  it('rejects a database url that is not postgres', () => {
    expect(() => loadConfig({ ...valid, DATABASE_URL: 'mysql://x' })).toThrow(ConfigError);
  });

  it('never echoes a secret value in the error message', () => {
    const secret = 'hunter2-very-secret';
    try {
      loadConfig({ ...valid, DATABASE_URL: `mysql://u:${secret}@h/db` });
      expect.unreachable('should have thrown');
    } catch (error) {
      expect((error as Error).message).not.toContain(secret);
    }
  });

  it('reads a Docker secret from NAME_FILE and prefers it over NAME', () => {
    const files: Record<string, string> = {
      '/run/secrets/db_url': 'postgres://s:s@db/tractivity\n',
    };
    const config = loadConfig(
      {
        ...valid,
        DATABASE_URL: 'postgres://ignored@x/y',
        DATABASE_URL_FILE: '/run/secrets/db_url',
      },
      (path) => {
        const content = files[path];
        if (content === undefined) throw new Error('ENOENT');
        return content;
      },
    );
    expect(config.DATABASE_URL).toBe('postgres://s:s@db/tractivity');
  });

  it('reports an unreadable secret file without leaking the path contents', () => {
    expect(() =>
      loadConfig({ ...valid, DATABASE_URL_FILE: '/missing' }, () => {
        throw new Error('ENOENT');
      }),
    ).toThrow(/DATABASE_URL_FILE/);
  });

  it('treats an empty string as unset', () => {
    expect(() => loadConfig({ ...valid, APP_URL: '' })).toThrow(ConfigError);
  });
});
