import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(apiRoot, '../..');

for (const file of [resolve(repoRoot, '.env'), resolve(apiRoot, '.env')]) {
  if (existsSync(file)) {
    loadDotenv({ path: file, override: false });
    break;
  }
}

process.env.DATABASE_URL ??= 'postgresql://qrew:qrew@localhost:5433/qrew?schema=public';

const args = process.argv.slice(2);
const generating = args[0] === 'generate';
const generatedClient = resolve(repoRoot, 'packages/database/generated/prisma/client.js');

const require = createRequire(import.meta.url);
const prismaCli = require.resolve('prisma/build/index.js');
let stderr = '';
const child = spawn(process.execPath, [prismaCli, ...args], {
  cwd: apiRoot,
  stdio: ['inherit', 'inherit', 'pipe'],
  env: process.env,
});
child.stderr.on('data', (chunk) => {
  stderr += chunk.toString();
  process.stderr.write(chunk);
});
child.on('exit', (code, signal) => {
  if (generating && code !== 0 && /EPERM/i.test(stderr) && existsSync(generatedClient)) {
    console.warn(
      'Prisma generate skipped: the query engine is locked by a running process (usually `pnpm dev`). Using the existing client.',
    );
    process.exit(0);
  }
  process.exit(signal ? 1 : (code ?? 1));
});
