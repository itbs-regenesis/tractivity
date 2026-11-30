// Runs after `next build`: the standalone folder is what the runner image copies, so it must not
// hold real data or secrets. File tracing copies the whole project when a route reads a path it
// cannot resolve (Revision 9 found the owner's Excel files, .env and secrets/ there); next.config.ts
// excludes them, and this check keeps it that way.
import { existsSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = '.next/standalone';
if (!existsSync(root)) {
  process.stdout.write('check-standalone: no standalone folder, nothing to check\n');
  process.exit(0);
}

const forbidden = [
  // Next itself copies the .env or .env.production it loaded to the top of the folder
  // (writeStandaloneDirectory in next/dist/build); the image never has one, because .dockerignore
  // keeps every .env out of the build context. Any other environment file is a leak.
  { test: (p) => /\/\.env(\.|$)/.test(p), why: 'an environment file' },
  { test: (p) => p.startsWith('secrets/'), why: 'the secrets folder' },
  { test: (p) => p.startsWith('backups/'), why: 'a backup' },
  { test: (p) => p.startsWith('data-history/'), why: 'history import data' },
  { test: (p) => p.startsWith('data/Data History/'), why: 'history import data' },
  { test: (p) => /\.(xlsx|pdf)$/i.test(p), why: 'an office or PDF file' },
  { test: (p) => /(^|\/)akun-[^/]*\.csv$/i.test(p), why: 'an account list' },
];

const found = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    const rel = relative(root, full).split('\\').join('/');
    // dependencies are traced from package files, never from the project folder
    if (rel === 'node_modules' || rel === '.next') continue;
    if (entry.isDirectory()) walk(full);
    else {
      const rule = forbidden.find((r) => r.test(rel));
      if (rule) found.push(`${rel} (${rule.why})`);
    }
  }
};
walk(root);

if (found.length > 0) {
  process.stderr.write(
    `check-standalone: the build output holds files that must never reach an image:\n${found
      .map((f) => `  - ${f}`)
      .join('\n')}\nAdd them to outputFileTracingExcludes in next.config.ts.\n`,
  );
  process.exit(1);
}
process.stdout.write('check-standalone: no real data or secrets in the build output\n');
