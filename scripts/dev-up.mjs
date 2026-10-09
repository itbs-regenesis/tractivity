// One command for local development: start the database, wait until healthy, run the app.
//   pnpm dev:up
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const COMPOSE = ['compose', '-f', 'docker/compose.dev.yml'];

function fail(message) {
  process.stderr.write(`dev:up: ${message}\n`);
  process.exit(1);
}

// Local only. .env is gitignored and contains development credentials, never production ones.
if (!existsSync('.env')) {
  copyFileSync('.env.example', '.env');
  process.stdout.write('dev:up: created .env from .env.example\n');
}

const info = spawnSync('docker', ['info'], { stdio: 'ignore' });
if (info.status !== 0) {
  fail('Docker is not running. Start Docker Desktop, wait until it says "running", then retry.');
}

process.stdout.write('dev:up: starting PostgreSQL ...\n');
const up = spawnSync('docker', [...COMPOSE, 'up', '-d', '--wait'], { stdio: 'inherit' });
if (up.status !== 0)
  fail(
    'the database did not become healthy. Check: docker compose -f docker/compose.dev.yml logs db',
  );

process.stdout.write('dev:up: database ready, starting Next.js ...\n');
// Run Next's own entry point with the current Node: no shell, so no quoting or pnpm.cmd issues.
const nextBin = createRequire(import.meta.url).resolve('next/dist/bin/next');
const next = spawn(process.execPath, [nextBin, 'dev'], {
  stdio: 'inherit',
  env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
});
next.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => next.kill(signal));
