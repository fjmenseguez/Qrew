import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, URL } from 'node:url';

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

function databaseNameFromUrl(url) {
  try {
    const path = new URL(url).pathname.replace(/^\//, '');
    return decodeURIComponent(path.split('/')[0] ?? '').split('?')[0] || 'postgres';
  } catch {
    return 'postgres';
  }
}

const args = mapArgs(process.argv.slice(2));
const needsLiveDatabase = args[0] === 'db' && args[1] !== undefined && args[1] !== 'seed';
const databaseUrl = process.env.DATABASE_URL?.trim() ?? '';

function databaseUrlForCli(url) {
  try {
    const parsed = new URL(url);
    parsed.searchParams.set('connection_limit', '1');
    parsed.searchParams.set('pool_size', '1');
    parsed.searchParams.set('connect_timeout', parsed.searchParams.get('connect_timeout') || '10');
    parsed.searchParams.set('pool_timeout', parsed.searchParams.get('pool_timeout') || '10');
    return parsed.href;
  } catch {
    return url;
  }
}

if (needsLiveDatabase) {
  if (!databaseUrl) {
    if (process.env.VERCEL === '1') {
      console.warn('[prisma] DATABASE_URL is not available at Vercel build time; skipping db migrate.');
      process.exit(0);
    }
    console.error('[prisma] DATABASE_URL is required for Prisma 8 db commands.');
    process.exit(1);
  }
  if (process.env.VERCEL === '1' && /localhost|127\.0\.0\.1/i.test(databaseUrl)) {
    console.warn('[prisma] Skipping migrate on Vercel because DATABASE_URL points at localhost.');
    process.exit(0);
  }
  process.env.DATABASE_URL = databaseUrlForCli(databaseUrl);
} else {
  process.env.DATABASE_URL ??= 'postgresql://qrew:qrew@localhost:5433/qrew?schema=public';
}

const require = createRequire(import.meta.url);
const prismaCli = require.resolve('prisma/package.json').replace(/package\.json$/, 'dist/prisma.js');

function run(cliArgs) {
  return new Promise((resolvePromise, reject) => {
    let tail = '';
    let sawMismatch = false;
    let sawMissing = false;
    let sawVerifyFailed = false;
    let sawUnsigned = false;
    let sawConnectionFailed = false;
    let sawNativeEnumReorder = false;
    let sawUsersRlsConsent = false;
    const scan = (text) => {
      const window = `${tail}${text}`;
      if (/mismatch:/i.test(window)) {
        sawMismatch = true;
      }
      if (/missing:/i.test(window)) {
        sawMissing = true;
      }
      if (/SCHEMA_VERIFICATION_FAILED/i.test(window)) {
        sawVerifyFailed = true;
      }
      if (/SIGN_SPACES_NOT_SIGNED/i.test(window)) {
        sawUnsigned = true;
      }
      if (/CONNECTION_FAILED|EMAXCONN|max clients reached/i.test(window)) {
        sawConnectionFailed = true;
      }
      if (/Native enum type .+ changed beyond appending/i.test(window)) {
        sawNativeEnumReorder = true;
      }
      if (/CLI\.CONSENT_REQUIRED|--allow public\.users|Disable row-level security on "users"/i.test(window)) {
        sawUsersRlsConsent = true;
      }
      tail = window.slice(-80);
    };
    const child = spawn(process.execPath, [prismaCli, ...cliArgs], {
      cwd: apiRoot,
      stdio: ['inherit', 'pipe', 'pipe'],
      env: process.env,
    });
    child.stdout?.on('data', (chunk) => {
      scan(chunk.toString());
      process.stdout.write(chunk);
    });
    child.stderr?.on('data', (chunk) => {
      scan(chunk.toString());
      process.stderr.write(chunk);
    });
    child.on('error', reject);
    child.on('exit', (code, signal) => {
      if (signal) {
        reject(new Error(`prisma ${cliArgs.join(' ')} interrupted (${signal})`));
        return;
      }
      resolvePromise({
        code: code ?? 1,
        sawMismatch,
        sawMissing,
        sawVerifyFailed,
        sawUnsigned,
        sawConnectionFailed,
        sawNativeEnumReorder,
        sawUsersRlsConsent,
      });
    });
  });
}

async function ensureErrorLogsTable() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    return;
  }
  const pg = await import('pg');
  const Client = pg.Client ?? pg.default?.Client;
  const client = new Client({ connectionString: url, connectionTimeoutMillis: 10_000 });
  try {
    await client.connect();
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.error_logs (
        actor_user_id uuid,
        created_at timestamptz(6) DEFAULT now() NOT NULL,
        id uuid NOT NULL,
        message text NOT NULL,
        organization_id uuid NOT NULL,
        payload jsonb DEFAULT '{}'::jsonb NOT NULL,
        request_id text,
        section text NOT NULL,
        PRIMARY KEY (id)
      )
    `);
    await client.query(
      'CREATE INDEX IF NOT EXISTS error_logs_organization_id_created_at_idx ON public.error_logs (organization_id, created_at)',
    );
    await client.query(
      'CREATE INDEX IF NOT EXISTS error_logs_organization_id_section_idx ON public.error_logs (organization_id, section)',
    );
    await client.query(`
      DO $$ BEGIN
        ALTER TABLE public.error_logs
          ADD CONSTRAINT error_logs_organization_id_fkey
          FOREIGN KEY (organization_id) REFERENCES public.organizations (id)
          ON DELETE CASCADE ON UPDATE CASCADE;
      EXCEPTION
        WHEN duplicate_object THEN NULL;
      END $$
    `);
    await client.query(
      'ALTER TABLE public.talent_profiles ADD COLUMN IF NOT EXISTS personal_email text',
    );
    await client.query(
      'CREATE INDEX IF NOT EXISTS talent_profiles_organization_id_personal_email_idx ON public.talent_profiles (organization_id, personal_email)',
    );
    console.info('[prisma] error_logs table is present');
  } catch (error) {
    console.error(
      '[prisma] could not ensure error_logs table',
      error instanceof Error ? error.message : error,
    );
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function finishMigrate(code) {
  await ensureErrorLogsTable();
  if (code !== 0 && process.env.VERCEL === '1') {
    console.error(
      `[prisma] migrate exited ${code} on Vercel; continuing the build against the existing database.`,
    );
    process.exit(0);
  }
  process.exit(code);
}

function sleep(ms) {
  return new Promise((resolveSleep) => {
    setTimeout(resolveSleep, ms);
  });
}

async function runWithRetry(cliArgs, attempts = 3) {
  let last = await run(cliArgs);
  for (let attempt = 1; attempt < attempts && last.code !== 0 && last.sawConnectionFailed; attempt += 1) {
    console.warn(`[prisma] connection failed for ${cliArgs.join(' ')}; retry ${attempt}/${attempts - 1} in 2s.`);
    await sleep(2_000);
    last = await run(cliArgs);
  }
  return last;
}

async function migrateDeploy() {
  const signed = await runWithRetry(['db', 'sign']);
  const onVercel = process.env.VERCEL === '1';
  console.info('[prisma] db sign', {
    code: signed.code,
    sawMismatch: signed.sawMismatch,
    sawMissing: signed.sawMissing,
    sawUnsigned: signed.sawUnsigned,
    sawConnectionFailed: signed.sawConnectionFailed,
    onVercel,
  });
  if (signed.code === 0) {
    const migrated = await runWithRetry(['db', 'migrate']);
    await finishMigrate(migrated.code);
  }

  if (signed.sawConnectionFailed) {
    console.error(
      '[prisma] db sign could not connect (Postgres session pool exhausted). Skipping migrate; live schema unchanged.',
    );
    await finishMigrate(signed.code);
  }

  const existingSchema = signed.sawMismatch || (signed.sawUnsigned && !signed.sawMissing);
  if (existingSchema) {
    if (onVercel) {
      console.warn(
        '[prisma] skipping db update on Vercel. Supabase RLS on public.users is intentional; additive patches still run.',
      );
      await finishMigrate(0);
    }
    const dbName = databaseNameFromUrl(process.env.DATABASE_URL ?? '');
    console.warn(
      `[prisma] existing database differs from the contract; reconciling with db update (confirm ${dbName}).`,
    );
    const updated = await runWithRetry([
      'db',
      'update',
      '--no-interactive',
      '--advance-ref',
      'db',
      '--confirm',
      dbName,
    ]);
    if (updated.code !== 0) {
      if (updated.sawUsersRlsConsent) {
        console.warn(
          '[prisma] db update wants to disable RLS on public.users; leaving RLS in place and applying additive patches only.',
        );
        await finishMigrate(0);
      }
      if (updated.sawNativeEnumReorder) {
        console.error(
          '[prisma] db update cannot reorder a Postgres native enum (Prisma 8 only appends values). Align the enum member order in schema.prisma with the live database, then retry. Not applying the empty-database baseline.',
        );
      } else {
        console.error(
          '[prisma] db update failed. Do not apply the empty-database baseline onto an existing database.',
        );
      }
      await finishMigrate(updated.code);
    }
    const migrated = await runWithRetry(['db', 'migrate']);
    await finishMigrate(migrated.code);
  }

  if (onVercel && signed.code !== 0 && !signed.sawMissing) {
    console.error('[prisma] db sign failed on Vercel without an empty-database signal; skipping migrate.');
    await finishMigrate(signed.code);
  }

  console.warn('[prisma] db sign skipped; applying Prisma 8 migrations (likely empty database).');
  const migrated = await runWithRetry(['db', 'migrate']);
  await finishMigrate(migrated.code);
}

if (args[0] === 'db' && args[1] === 'migrate') {
  await migrateDeploy();
}

process.exit((await run(args)).code);
