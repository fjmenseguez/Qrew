/**
 * Stop Humand + Target Recruit syncs that are flagged running (and clear locks)
 * so Vercel cron / self-chain becomes a no-op.
 *
 *   pnpm --filter @qrew/api sync:stop -- --all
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

function stopSettings(provider: string, value: unknown): Record<string, string> {
  const settings = asSettings(value);
  const now = new Date().toISOString();
  if (provider === 'HUMAND') {
    return {
      ...settings,
      humandSyncRunning: 'false',
      humandSyncLockUntil: '',
      humandEmployeesRunning: 'false',
      humandTimeOffRunning: 'false',
      humandEmployeesCancel: 'true',
      humandTimeOffCancel: 'true',
      humandEmployeesLockUntil: '',
      humandTimeOffLockUntil: '',
      humandCursorStep: 'employees',
      humandEmployeesPage: '1',
      humandTimeOffPage: '1',
      lastSyncMessage: 'Jobs stopped.',
      lastSyncAt: now,
    };
  }
  return {
    ...settings,
    trSyncRunning: 'false',
    trSyncLockUntil: '',
    trRunningAccounts: 'false',
    trRunningJobs: 'false',
    trRunningApplicants: 'false',
    trRunningAllocations: 'false',
    trRunningHours: 'false',
    trCancelAccounts: 'true',
    trCancelJobs: 'true',
    trCancelApplicants: 'true',
    trCancelAllocations: 'true',
    trCancelHours: 'true',
    lastSyncMessage: 'Jobs stopped.',
    lastSyncAt: now,
  };
}

async function main() {
  const rows = await prisma.organizationIntegration.findMany({
    where: { provider: { in: ['HUMAND', 'TARGET_RECRUIT'] } },
    select: { id: true, provider: true, organizationId: true, settings: true, enabled: true },
  });
  for (const row of rows) {
    const before = asSettings(row.settings);
    const running =
      row.provider === 'HUMAND'
        ? before.humandSyncRunning === 'true'
        : before.trSyncRunning === 'true';
    await prisma.organizationIntegration.update({
      where: { id: row.id },
      data: { settings: stopSettings(row.provider, row.settings) },
    });
    console.info(
      `Stopped ${row.provider} org=${row.organizationId} enabled=${row.enabled} wasRunning=${running}`,
    );
  }
  console.info(`Updated ${rows.length} integration row(s).`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
