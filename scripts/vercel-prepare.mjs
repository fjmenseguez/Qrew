/**
 * Colocate compiled API + workspace packages next to the Vercel function entry (api/).
 * Serverless isolation often misses monorepo paths outside api/.
 */
import { createRequire } from 'node:module';
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const root = process.cwd();
const bundleRoot = join(root, 'api', '_bundle');

function copyDir(from, to) {
  if (!existsSync(from)) {
    throw new Error(`vercel-prepare: missing ${from}`);
  }
  mkdirSync(to, { recursive: true });
  cpSync(from, to, { recursive: true });
}

/** Schema + SQL only — seed/bootstrap .ts imports apps/api/src and breaks Vercel function compile. */
function copyPrismaMigrateFiles() {
  const from = join(root, 'apps', 'api', 'prisma');
  const to = join(bundleRoot, 'prisma');
  const schema = join(from, 'schema.prisma');
  const migrations = join(from, 'migrations');
  if (!existsSync(schema) || !existsSync(migrations)) {
    throw new Error('vercel-prepare: missing prisma schema or migrations');
  }
  mkdirSync(to, { recursive: true });
  copyFileSync(schema, join(to, 'schema.prisma'));
  copyDir(migrations, join(to, 'migrations'));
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
copyPrismaMigrateFiles();
mkdirSync(join(bundleRoot, 'scripts'), { recursive: true });
copyFileSync(join(root, 'apps', 'api', 'scripts', 'prisma.mjs'), join(bundleRoot, 'scripts', 'prisma.mjs'));
try {
  const require = createRequire(join(root, 'apps', 'api', 'package.json'));
  const prismaRoot = dirname(require.resolve('prisma/package.json'));
  copyDir(prismaRoot, join(bundleRoot, 'node_modules', 'prisma'));
} catch (error) {
  console.warn(
    'vercel-prepare: could not copy prisma CLI into the function bundle',
    error instanceof Error ? error.message : error,
  );
}

for (const name of ['config', 'types', 'database', 'mail', 'automation']) {
  copyWorkspacePackage(name, { includeGenerated: name === 'database' });
}

const handlerSrc = join(root, 'apps', 'api', 'dist', 'vercel-handler.js');
if (!existsSync(handlerSrc)) {
  throw new Error('vercel-prepare: missing apps/api/dist/vercel-handler.js — rebuild @qrew/api');
}
copyFileSync(handlerSrc, join(bundleRoot, 'handler.mjs'));

console.info(`vercel-prepare: wrote ${bundleRoot} (api-dist, prisma, @qrew packages, handler.mjs)`);