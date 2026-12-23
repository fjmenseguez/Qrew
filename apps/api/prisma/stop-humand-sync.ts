/**
 * Stop a Humand sync that is stuck as "running" so Sync now can start a new cycle.
 * Does not delete talent, users, or the API key.
 *
 * PowerShell (uses DATABASE_URL from repo .env):
 *   pnpm --filter @qrew/api humand:stop -- --all
 *   pnpm --filter @qrew/api humand:stop -- --org=distillery
 */
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';
import { PrismaClient } from '@qrew/database';

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(apiRoot, '../..');
for (const file of [resolve(repoRoot, '.env'), resolve(apiRoot, '.env')]) {
  if (existsSync(file)) {
    loadDotenv({ path: file, override: false });
    break;
  }
}

const prisma = new PrismaClient();

function parseArgs(argv: string[]) {
  let all = false;
  let slug: string | null = null;
  for (const raw of argv) {
    if (raw === '--all') {
      all = true;
    } else if (raw.startsWith('--org=')) {
      slug = raw.slice('--org='.length).trim() || null;
    }
  }
  return { all, slug };
}

function asSettings(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item === 'string') {
      result[key] = item;
    }
  }
  return result;
}

function stopHumandSettings(value: unknown): Record<string, string> {
  const settings = asSettings(value);
  return {
    ...settings,
    humandSyncRunning: 'false',
    humandCursorStep: 'employees',
    humandEmployeesPage: '1',
    humandTimeOffPage: '1',
    humandCycleEmployees: '0',
    humandCycleLeaveDays: '0',
    humandCycleTimeOff: '0',
    humandTotalEmployees: '',
    humandTotalTimeOff: '',
    humandCycleCompletedAt: '',
    humandSyncLockUntil: '',
    lastSyncMessage: 'Humand sync stopped manually. Ready to run again.',
    lastSyncAt: new Date().toISOString(),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.all && !args.slug) {
    console.error('Pass --all or --org=<slug>.');
    process.exit(1);
  }
  const org = args.slug
    ? await prisma.organization.findUnique({
        where: { slug: args.slug },
        select: { id: true, name: true, slug: true },
      })
    : null;
  if (args.slug && !org) {
    console.error(`Organization slug not found: ${args.slug}`);
    process.exit(1);
  }
  const rows = await prisma.organizationIntegration.findMany({
    where: {
      provider: 'HUMAND',
      ...(org ? { organizationId: org.id } : {}),
    },
    select: { id: true, organizationId: true, settings: true, enabled: true },
  });
  if (rows.length === 0) {
    console.info('No Humand integration rows found.');
    return;
  }
  for (const row of rows) {
    const before = asSettings(row.settings);
    await prisma.organizationIntegration.update({
      where: { id: row.id },
      data: { settings: stopHumandSettings(row.settings) },
    });
    console.info(
      `Stopped Humand for org ${row.organizationId} (enabled=${row.enabled}, wasRunning=${before.humandSyncRunning === 'true'}).`,
    );
  }
  console.info('Cron will skip this tenant until you click Sync now.');
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
