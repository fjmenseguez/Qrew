import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(apiRoot, '../..');

try {
  const { config: loadDotenv } = await import('dotenv');
  for (const file of [resolve(repoRoot, '.env'), resolve(apiRoot, '.env')]) {
    if (existsSync(file)) {
      loadDotenv({ path: file, override: false });
      break;
    }
  }
} catch {
  // Vercel injects DATABASE_URL; dotenv is optional in the function bundle.
}

const args = process.argv.slice(2);
const generating = args[0] === 'generate';
const needsLiveDatabase = args[0] === 'migrate' || args[0] === 'db';
const databaseUrl = process.env.DATABASE_URL?.trim() ?? '';

if (needsLiveDatabase) {
  if (!databaseUrl) {
    console.error('[prisma] DATABASE_URL is required for migrate deploy.');
    process.exit(1);
  }
  if (process.env.VERCEL === '1' && /localhost|127\.0\.0\.1/i.test(databaseUrl)) {
    console.error('[prisma] Refusing to migrate a localhost DATABASE_URL on Vercel.');
    process.exit(1);
  }
} else {
  process.env.DATABASE_URL ??= 'postgresql://qrew:qrew@localhost:5433/qrew?schema=public';
}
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
