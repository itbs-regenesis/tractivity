// Writes docs/openapi.json from the registered routes. A test fails when the committed file is stale.
//   pnpm docs:openapi
import { writeFileSync } from 'node:fs';
import { buildOpenApi } from '../src/server/http/openapi';

writeFileSync('docs/openapi.json', `${JSON.stringify(buildOpenApi(), null, 2)}\n`);
process.stdout.write('docs:openapi: wrote docs/openapi.json\n');
