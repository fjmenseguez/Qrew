/**
 * Colocate compiled API + workspace packages next to the Vercel function entry (api/).
 * Serverless isolation often misses monorepo paths outside api/.
 */
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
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

function copyWorkspacePackage(name, { includeGenerated = false } = {}) {
  const pkgRoot = join(root, 'packages', name);
  const dist = join(pkgRoot, 'dist');
  const pkgJson = join(pkgRoot, 'package.json');
  const to = join(bundleRoot, 'node_modules', '@qrew', name);

  if (!existsSync(pkgJson)) {
    throw new Error(`vercel-prepare: missing ${pkgJson}`);
  }
  if (!existsSync(dist)) {
    throw new Error(`vercel-prepare: missing packages/${name}/dist — run turbo build first`);
  }

  mkdirSync(to, { recursive: true });
  copyFileSync(pkgJson, join(to, 'package.json'));
  copyDir(dist, join(to, 'dist'));
  if (includeGenerated) {
    copyDir(join(pkgRoot, 'generated'), join(to, 'generated'));
  }
}

rmSync(bundleRoot, { recursive: true, force: true });
mkdirSync(bundleRoot, { recursive: true });

// Without this, Node treats compiled `api-dist/*.js` as CommonJS on Vercel (repo root has no "type": "module").
writeFileSync(join(bundleRoot, 'package.json'), JSON.stringify({ private: true, type: 'module' }, null, 2) + '\n');

copyDir(join(root, 'apps', 'api', 'dist'), join(bundleRoot, 'api-dist'));
copyDir(join(root, 'packages', 'database', 'generated'), join(bundleRoot, 'prisma-generated'));

for (const name of ['config', 'types', 'database', 'mail', 'automation']) {
  copyWorkspacePackage(name, { includeGenerated: name === 'database' });
}

const handlerSrc = join(root, 'apps', 'api', 'dist', 'vercel-handler.js');
if (!existsSync(handlerSrc)) {
  throw new Error('vercel-prepare: missing apps/api/dist/vercel-handler.js — rebuild @qrew/api');
}
copyFileSync(handlerSrc, join(bundleRoot, 'handler.mjs'));

console.info(`vercel-prepare: wrote ${bundleRoot} (api-dist, prisma, @qrew packages, handler.mjs)`);