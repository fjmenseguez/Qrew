import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Apply pending Prisma migrations (`migrate deploy`). Used on long-running
 * process boot. Vercel serverless skips this — migrate runs in the Vercel build.
 */
export function shouldMigrateOnBoot(): boolean {
  if (process.env.MIGRATE_ON_BOOT === 'false') {
    return false;
  }
  if (process.env.VERCEL === '1') {
    return false;
  }
  return Boolean(process.env.DATABASE_URL?.trim());
}

export function runMigrations(): Promise<void> {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(here, '../scripts/prisma.mjs'),
    resolve(here, '../../scripts/prisma.mjs'),
  ];
  const prismaScript = candidates.find((file) => existsSync(file));
  if (!prismaScript) {
    throw new Error(`prisma.mjs not found. Tried: ${candidates.join(', ')}`);
  }

  return new Promise((resolvePromise, reject) => {
    console.info('[api] applying database migrations');
    const child = spawn(process.execPath, [prismaScript, 'migrate', 'deploy'], {
      env: process.env,
      stdio: 'inherit',
    });
    child.on('error', reject);
    child.on('exit', (code, signal) => {
      if (code === 0) {
        console.info('[api] migrations up to date');
        resolvePromise();
        return;
      }
      reject(new Error(`prisma migrate deploy failed (${signal ?? code})`));
    });
  });
}