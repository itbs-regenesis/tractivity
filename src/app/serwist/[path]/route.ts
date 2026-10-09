import { spawnSync } from 'node:child_process';
import { createSerwistRoute } from '@serwist/turbopack';

// Revision of the offline page in the precache. A new revision makes clients refetch it.
// Docker builds have no .git, so APP_REVISION (a build argument) takes precedence.
function resolveRevision(): string {
  const fromEnv = process.env.APP_REVISION?.trim();
  if (fromEnv) return fromEnv;
  const git = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf-8' });
  const fromGit = git.status === 0 ? git.stdout.trim() : '';
  return fromGit || crypto.randomUUID();
}

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute(
  {
    additionalPrecacheEntries: [{ url: '/~offline', revision: resolveRevision() }],
    swSrc: 'src/app/sw.ts',
    useNativeEsbuild: true,
  },
);
