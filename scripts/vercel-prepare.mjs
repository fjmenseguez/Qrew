/**
 * Colocate compiled API + workspace packages next to the Vercel function entry (api/).
 * Serverless isolation often misses monorepo paths outside api/.
 */
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const bundleRoot = join(root, 'api', '_bundle');

function copyDir(from, to, filter) {
  if (!existsSync(from)) {
    throw new Error(`vercel-prepare: missing ${from}`);
  }
  mkdirSync(to, { recursive: true });
  cpSync(from, to, { recursive: true, filter });
}

rmSync(bundleRoot, { recursive: true, force: true });
mkdirSync(bundleRoot, { recursive: true });

copyDir(join(root, 'apps', 'api', 'dist'), join(bundleRoot, 'api-dist'));
copyDir(join(root, 'packages', 'database', 'generated'), join(bundleRoot, 'prisma-generated'));

const bundleNm = join(bundleRoot, 'node_modules', '@qrew');
mkdirSync(bundleNm, { recursive: true });

for (const name of ['config', 'types', 'database', 'mail', 'automation']) {
  const pkgRoot = join(root, 'packages', name);
  if (!existsSync(pkgRoot)) {
    continue;
  }
  copyDir(pkgRoot, join(bundleNm, name), (src) => {
    const base = src.replace(/\\/g, '/');
    if (base.includes('/node_modules/')) {
      return false;
    }
    if (base.endsWith('/src') || base.includes('/src/')) {
      return false;
    }
    return true;
  });
}

const handlerSrc = join(root, 'apps', 'api', 'dist', 'vercel-handler.js');
if (!existsSync(handlerSrc)) {
  throw new Error('vercel-prepare: missing apps/api/dist/vercel-handler.js — rebuild @qrew/api');
}
copyFileSync(handlerSrc, join(bundleRoot, 'handler.mjs'));

console.info(`vercel-prepare: wrote ${bundleRoot} (api-dist, prisma, @qrew packages, handler.mjs)`);