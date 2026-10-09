// Runs the production build exactly as the Docker image will: the Next "standalone" server.
// Next does not copy static assets into the standalone folder, so this script does it first.
//   pnpm build && pnpm start
import { spawn } from 'node:child_process';
import { cpSync, existsSync } from 'node:fs';

const standalone = '.next/standalone';
if (!existsSync(`${standalone}/server.js`)) {
  process.stderr.write('start: no production build found. Run "pnpm build" first.\n');
  process.exit(1);
}

cpSync('.next/static', `${standalone}/.next/static`, { recursive: true });
if (existsSync('public')) cpSync('public', `${standalone}/public`, { recursive: true });

const server = spawn(process.execPath, [`${standalone}/server.js`], {
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'production',
    NEXT_TELEMETRY_DISABLED: '1',
    PORT: process.env.PORT ?? '3000',
    HOSTNAME: process.env.HOSTNAME_BIND ?? '127.0.0.1',
  },
});
server.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal));
