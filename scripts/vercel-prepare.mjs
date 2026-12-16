/**
 * Colocate compiled API + workspace packages next to the Vercel function entry (api/).
 * Serverless isolation often misses monorepo paths outside api/.
 */
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const bundleRoot = join(root, 'api', '_bundle');

function copyDir(from, to) {
  if (!existsSync(from)) {
    throw new Error(`vercel-prepare: missing ${from}`);
  }
  mkdirSync(to, { recursive: true });
  cpSync(from, to, { recursive: true });
}

rmSync(bundleRoot, { recursive: true, force: true });
mkdirSync(bundleRoot, { recursive: true });

copyDir(join(root, 'apps', 'api', 'dist'), join(bundleRoot, 'api-dist'));
copyDir(join(root, 'packages', 'database', 'generated'), join(bundleRoot, 'prisma-generated'));

for (const name of ['config', 'types', 'database', 'mail', 'automation']) {
  const dist = join(root, 'packages', name, 'dist');
  if (existsSync(dist)) {
    copyDir(dist, join(bundleRoot, 'packages', name, 'dist'));
  }
}

console.info(`vercel-prepare: wrote ${bundleRoot}`);