/**
 * Colocate compiled API + workspace packages next to the Vercel function entry (api/).
 * Serverless isolation often misses monorepo paths outside api/.
 */
import { createRequire } from 'node:module';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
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

function copyIfExists(from, to) {
  if (!existsSync(from)) {
    return false;
  }
  mkdirSync(dirname(to), { recursive: true });
  cpSync(from, to, { recursive: true });
  return true;
}

/** Schema + Prisma 8 contract/migrations for `db migrate` on long-running boots. */
function copyPrismaMigrateFiles() {
  const from = join(root, 'apps', 'api', 'prisma');
  const to = join(bundleRoot, 'prisma');
  const schema = join(from, 'schema.prisma');
  if (!existsSync(schema)) {
    throw new Error('vercel-prepare: missing prisma schema');
  }
  mkdirSync(to, { recursive: true });
  copyFileSync(schema, join(to, 'schema.prisma'));
  copyIfExists(join(root, 'apps', 'api', 'prisma.config.ts'), join(bundleRoot, 'prisma.config.ts'));
  copyIfExists(join(root, 'apps', 'api', 'migrations'), join(bundleRoot, 'migrations'));
  patchPrismaMigrationTypeImports(join(bundleRoot, 'migrations'));
  copyIfExists(join(root, 'packages', 'database', 'src', 'prisma'), join(bundleRoot, 'prisma-contract'));
}

/** Prisma emits `from '.../contract'` (no extension). Vercel tsc uses NodeNext and fails TS2835. */
function patchPrismaMigrationTypeImports(migrationsRoot) {
  if (!existsSync(migrationsRoot)) {
    return;
  }
  const stack = [migrationsRoot];
  while (stack.length > 0) {
    const dir = stack.pop();
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        stack.push(path);
        continue;
      }
      if (!name.endsWith('.ts')) {
        continue;
      }
      const source = readFileSync(path, 'utf8');
      const next = source.replace(
        /from '((?:\.\.\/)+snapshots\/[^']+\/contract)'/g,
        "from '$1.js'",
      );
      if (next !== source) {
        writeFileSync(path, next);
      }
    }
  }
}

function copyWorkspacePackage(name) {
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
}

rmSync(bundleRoot, { recursive: true, force: true });
mkdirSync(bundleRoot, { recursive: true });

writeFileSync(join(bundleRoot, 'package.json'), JSON.stringify({ private: true, type: 'module' }, null, 2) + '\n');

copyDir(join(root, 'apps', 'api', 'dist'), join(bundleRoot, 'api-dist'));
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
  copyWorkspacePackage(name);
}

const handlerSrc = join(root, 'apps', 'api', 'dist', 'vercel-handler.js');
if (!existsSync(handlerSrc)) {
  throw new Error('vercel-prepare: missing apps/api/dist/vercel-handler.js — rebuild @qrew/api');
}
copyFileSync(handlerSrc, join(bundleRoot, 'handler.mjs'));

console.info(`vercel-prepare: wrote ${bundleRoot} (api-dist, prisma, @qrew packages, handler.mjs)`);
