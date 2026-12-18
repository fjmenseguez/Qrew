import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Apply pending Prisma migrations (`migrate deploy`) on long-running process boot.
 * Vercel serverless skips this unless MIGRATE_ON_BOOT=true: the Prisma CLI/schema
 * engine is incomplete in the function, and a failed deploy was taking the API down.
 * Vercel still runs `db:migrate` in the build against DATABASE_URL.
 */
export function shouldMigrateOnBoot(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (env.MIGRATE_ON_BOOT === 'false') {
    return false;
  }
  if (!env.DATABASE_URL?.trim()) {
    return false;
  }
  if (env.VERCEL === '1' && env.MIGRATE_ON_BOOT !== 'true') {
    return false;
  }
  return true;
}

export function prismaScriptCandidates(here: string, cwd: string): string[] {
  return [
    resolve(here, '../../scripts/prisma.mjs'),
    resolve(here, '../scripts/prisma.mjs'),
    resolve(here, '../../../scripts/prisma.mjs'),
    resolve(cwd, 'api/_bundle/scripts/prisma.mjs'),
    resolve(cwd, 'scripts/prisma.mjs'),
    resolve(cwd, 'apps/api/scripts/prisma.mjs'),
  ];
}

export function findPrismaScript(
  here = dirname(fileURLToPath(import.meta.url)),
  cwd = process.cwd(),
): string | null {
  return prismaScriptCandidates(here, cwd).find((file) => existsSync(file)) ?? null;
}

export function runMigrations(): Promise<void> {
  const prismaScript = findPrismaScript();
  if (!prismaScript) {
    const message = `prisma.mjs not found. Tried: ${prismaScriptCandidates(
      dirname(fileURLToPath(import.meta.url)),
      process.cwd(),
    ).join(', ')}`;
    if (process.env.VERCEL === '1') {
      console.warn(`[api] ${message}; relying on Vercel build migrate`);
      return Promise.resolve();
    }
    return Promise.reject(new Error(message));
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
