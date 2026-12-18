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

function mapArgs(raw) {
  if (raw[0] === 'generate') {
    return ['contract', 'emit'];
  }
  if (raw[0] === 'migrate' && raw[1] === 'deploy') {
    return ['db', 'migrate'];
  }
  if (raw[0] === 'migrate' && raw[1] === 'dev') {
    return ['db', 'update'];
  }
  if (raw[0] === 'db' && raw[1] === 'seed') {
    throw new Error('Prisma 8 has no seed command. Run: pnpm --filter @qrew/api exec tsx prisma/seed.ts');
  }
  return raw;
}

const args = mapArgs(process.argv.slice(2));
const needsLiveDatabase = args[0] === 'db' && args[1] !== undefined && args[1] !== 'seed';
const databaseUrl = process.env.DATABASE_URL?.trim() ?? '';

if (needsLiveDatabase) {
  if (!databaseUrl) {
    console.error('[prisma] DATABASE_URL is required for Prisma 8 db commands.');
    process.exit(1);
  }
  if (process.env.VERCEL === '1' && /localhost|127\.0\.0\.1/i.test(databaseUrl)) {
    console.error('[prisma] Refusing to migrate a localhost DATABASE_URL on Vercel.');
    process.exit(1);
  }
} else {
  process.env.DATABASE_URL ??= 'postgresql://qrew:qrew@localhost:5433/qrew?schema=public';
}

const require = createRequire(import.meta.url);
const prismaCli = require.resolve('prisma/package.json').replace(/package\.json$/, 'dist/prisma.js');

function run(cliArgs) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [prismaCli, ...cliArgs], {
      cwd: apiRoot,
      stdio: 'inherit',
      env: process.env,
    });
    child.on('error', reject);
    child.on('exit', (code, signal) => {
      if (signal) {
        reject(new Error(`prisma ${cliArgs.join(' ')} interrupted (${signal})`));
        return;
      }
      resolvePromise(code ?? 1);
    });
  });
}

if (args[0] === 'db' && args[1] === 'migrate') {
  const signed = await run(['db', 'sign']);
  if (signed !== 0) {
    console.warn('[prisma] db sign skipped or failed; applying Prisma 8 migrations (empty or unsigned database).');
  }
  const migrated = await run(['db', 'migrate']);
  process.exit(migrated);
}

process.exit(await run(args));
