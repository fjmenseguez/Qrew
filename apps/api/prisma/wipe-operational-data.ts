/**
 * Wipe Humand / Target Recruit operational data, including imported users.
 * Keeps Admin logins, integration credentials, API keys, modules, holidays,
 * pipelines, and other settings.
 *
 * PowerShell:
 *   $env:CONFIRM = 'WIPE_OPERATIONAL_DATA'
 *   pnpm --filter @qrew/api wipe:operational -- --all
 *   pnpm --filter @qrew/api wipe:operational -- --org=acme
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

const CONFIRM = 'WIPE_OPERATIONAL_DATA';

const PROGRESS_SETTING =
  /^(trDone|trTotal|trCursor|trCompletedAt|trSyncRunning|trUnchanged|trSkip|lastSync|humandCursor|humandEmployees|humandTimeOff|humandCycle|humandSkip|humandIdToEmail|humandReportsTo|humandSyncRunning)/i;

function parseArgs(argv: string[]) {
  let all = false;
  let slug: string | null = null;
  let yes = process.env.CONFIRM === CONFIRM;
  for (const raw of argv) {
    if (raw === '--all') {
      all = true;
    } else if (raw === '--yes') {
      yes = true;
    } else if (raw.startsWith('--org=')) {
      slug = raw.slice('--org='.length).trim() || null;
    }
  }
  return { all, slug, yes };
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

function stripProgressSettings(value: unknown): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [key, item] of Object.entries(asSettings(value))) {
    if (PROGRESS_SETTING.test(key)) {
      continue;
    }
    next[key] = item;
  }
  return next;
}

async function resetIntegrationProgress(organizationId?: string) {
  const rows = await prisma.organizationIntegration.findMany({
    where: organizationId ? { organizationId } : undefined,
    select: { id: true, provider: true, settings: true },
  });
  for (const row of rows) {
    const cleaned = stripProgressSettings(row.settings);
    await prisma.organizationIntegration.update({
      where: { id: row.id },
      data: { settings: cleaned },
    });
    console.info(`  kept ${row.provider} credentials; cleared sync progress (${row.id})`);
  }
  return rows.length;
}

type WipeModel = {
  deleteMany: (args?: { where?: Record<string, unknown> }) => Promise<{ count: number }>;
  findMany: (args?: AnyRecord) => Promise<Array<{ id: string }>>;
};

type AnyRecord = Record<string, unknown>;

async function wipe(label: string, model: WipeModel, where?: Record<string, unknown>) {
  const result = await model.deleteMany(where ? { where } : {});
  console.info(`  ${label}: ${result.count}`);
}

async function idsOf(model: WipeModel, organizationId?: string) {
  const rows = await model.findMany({
    where: organizationId ? { organizationId } : undefined,
    select: { id: true },
  });
  return rows.map((row) => row.id);
}

async function wipeByIds(label: string, model: WipeModel, field: string, ids: string[]) {
  if (ids.length === 0) {
    console.info(`  ${label}: 0`);
    return;
  }
  let total = 0;
  for (let i = 0; i < ids.length; i += 400) {
    const chunk = ids.slice(i, i + 400);
    const result = await model.deleteMany({ where: { [field]: { in: chunk } } });
    total += result.count;
  }
  console.info(`  ${label}: ${total}`);
}

async function wipeOperational(organizationId?: string) {
  const org = organizationId ? { organizationId } : undefined;
  await prisma.account.updateMany({
    ...(org ? { where: org } : {}),
    data: { parentAccountId: null },
  });

  const timesheetIds = await idsOf(prisma.timesheet, organizationId);
  await wipeByIds('timesheet decisions', prisma.timesheetDecision, 'timesheetId', timesheetIds);
  await wipeByIds('timesheet entries', prisma.timesheetEntry, 'timesheetId', timesheetIds);
  await wipe('timesheets', prisma.timesheet, org);

  const projectIds = await idsOf(prisma.deliveryProject, organizationId);
  await wipeByIds('delivery health', prisma.deliveryHealthSnapshot, 'projectId', projectIds);
  await wipeByIds('delivery milestones', prisma.deliveryMilestone, 'projectId', projectIds);
  await wipeByIds('delivery tasks', prisma.deliveryProjectTask, 'projectId', projectIds);
  await wipeByIds('delivery members', prisma.deliveryProjectMember, 'projectId', projectIds);
  await wipe('allocations', prisma.allocation, org);

  const requestIds = await idsOf(prisma.staffingRequest, organizationId);
  await wipeByIds('staffing requirements', prisma.staffingRequirement, 'requestId', requestIds);
  await wipe('staffing requests', prisma.staffingRequest, org);

  const talentIds = await idsOf(prisma.talentProfile, organizationId);
  const skillIds: string[] = [];
  for (let i = 0; i < talentIds.length; i += 400) {
    const chunk = talentIds.slice(i, i + 400);
    const rows = await prisma.talentSkill.findMany({
      where: { talentProfileId: { in: chunk } },
      select: { id: true },
    });
    skillIds.push(...rows.map((row) => row.id));
  }
  await wipeByIds('skill assessments', prisma.skillAssessment, 'talentSkillId', skillIds);
  await wipeByIds('talent skills', prisma.talentSkill, 'talentProfileId', talentIds);
  await wipeByIds('certifications', prisma.certification, 'talentProfileId', talentIds);
  await wipeByIds('career goals', prisma.careerGoal, 'talentProfileId', talentIds);
  await wipeByIds('career events', prisma.careerEvent, 'talentProfileId', talentIds);
  await wipe('performance reviews', prisma.performanceReview, org);
  await wipe('performance cycles', prisma.performanceCycle, org);
  await wipe('talent availability', prisma.talentAvailability, org);

  const interviewIds = await idsOf(prisma.interview, organizationId);
  await wipeByIds('interview feedback', prisma.interviewFeedback, 'interviewId', interviewIds);
  await wipe('interviews', prisma.interview, org);
  await wipe('offers', prisma.offer, org);
  await wipe('placements', prisma.placement, org);

  const submissionIds = await idsOf(prisma.submission, organizationId);
  await wipeByIds('submission history', prisma.submissionStageHistory, 'submissionId', submissionIds);
  await wipe('submissions', prisma.submission, org);

  const jobIds = await idsOf(prisma.job, organizationId);
  await wipeByIds('job skill requirements', prisma.jobSkillRequirement, 'jobId', jobIds);
  await wipe('jobs', prisma.job, org);

  const candidateIds = await idsOf(prisma.candidate, organizationId);
  await wipeByIds('candidate resumes', prisma.candidateResume, 'candidateId', candidateIds);
  await wipeByIds('candidate skills', prisma.candidateSkill, 'candidateId', candidateIds);
  await wipeByIds('candidate experience', prisma.candidateExperience, 'candidateId', candidateIds);
  await wipeByIds('candidate education', prisma.candidateEducation, 'candidateId', candidateIds);
  await wipe('candidates', prisma.candidate, org);

  await wipe('CRM activities', prisma.crmActivity, org);
  const opportunityIds = await idsOf(prisma.opportunity, organizationId);
  await wipeByIds('opportunity history', prisma.opportunityStageHistory, 'opportunityId', opportunityIds);
  await wipe('opportunities', prisma.opportunity, org);
  await wipe('leads', prisma.lead, org);
  await wipe('contacts', prisma.contact, org);
  await wipe('delivery projects', prisma.deliveryProject, org);
  await wipe('talent profiles', prisma.talentProfile, org);
  await wipe('accounts', prisma.account, org);

  const executionIds = await idsOf(prisma.automationExecution, organizationId);
  await wipeByIds('automation steps', prisma.automationExecutionStep, 'executionId', executionIds);
  await wipe('automation executions', prisma.automationExecution, org);
  await wipe('automation notifications', prisma.automationNotification, org);
  await wipe('analytics exports', prisma.analyticsExportJob, org);
  await wipe('error logs', prisma.errorLog, org);
  await wipe('audit logs', prisma.auditLog, org);
  await wipeImportedUsers(organizationId);
}

async function wipeImportedUsers(organizationId?: string) {
  const memberships = await prisma.membership.findMany({
    where: organizationId ? { organizationId } : undefined,
    select: { id: true, userId: true },
  });
  const membershipIds = memberships.map((row) => row.id);
  const adminMembershipIds = new Set<string>();
  for (let i = 0; i < membershipIds.length; i += 400) {
    const chunk = membershipIds.slice(i, i + 400);
    const links = await prisma.membershipRole.findMany({
      where: { membershipId: { in: chunk } },
      select: { membershipId: true, roleId: true },
    });
    const roleIds = [...new Set(links.map((link) => link.roleId))];
    if (roleIds.length === 0) {
      continue;
    }
    const roles = await prisma.role.findMany({
      where: { id: { in: roleIds } },
      select: { id: true, key: true },
    });
    const adminRoleIds = new Set(roles.filter((role) => role.key === 'admin').map((role) => role.id));
    for (const link of links) {
      if (adminRoleIds.has(link.roleId)) {
        adminMembershipIds.add(link.membershipId);
      }
    }
  }
  const keepUserIds = new Set<string>();
  const dropMembershipIds: string[] = [];
  const dropUserIds = new Set<string>();
  for (const membership of memberships) {
    if (adminMembershipIds.has(membership.id)) {
      keepUserIds.add(membership.userId);
      continue;
    }
    dropMembershipIds.push(membership.id);
    dropUserIds.add(membership.userId);
  }
  await wipeByIds('membership roles', prisma.membershipRole, 'membershipId', dropMembershipIds);
  await wipeByIds('memberships', prisma.membership, 'id', dropMembershipIds);

  const candidates = [...dropUserIds].filter((id) => !keepUserIds.has(id));
  await wipeByIds('sessions', prisma.session, 'userId', candidates);
  await wipeByIds('invitations', prisma.invitation, 'createdBy', candidates);
  await wipeByIds('saved views', prisma.savedView, 'userId', candidates);
  await wipeByIds('identities', prisma.userIdentity, 'userId', candidates);
  await wipeByIds('action tokens', prisma.userActionToken, 'userId', candidates);

  const stillMember = new Set(
    (
      await prisma.membership.findMany({
        where: candidates.length ? { userId: { in: candidates } } : { userId: { in: [] } },
        select: { userId: true },
      })
    ).map((row) => row.userId),
  );
  const deleteUserIds = candidates.filter((id) => !stillMember.has(id));
  await wipeByIds('users', prisma.user, 'id', deleteUserIds);
}

function logDatabaseTarget() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is not set. Use the Supabase Session pooler URI with ?schema=public.');
    process.exit(1);
  }
  try {
    const parsed = new URL(url);
    console.info(`Database target: ${parsed.hostname}:${parsed.port || '5432'}${parsed.pathname}`);
    if (/localhost|127\.0\.0\.1/i.test(parsed.hostname)) {
      console.warn('This is a local database, not Supabase. Set DATABASE_URL to the Session pooler URI first.');
    }
  } catch {
    console.error('DATABASE_URL is not a valid URL.');
    process.exit(1);
  }
}

async function main() {
  logDatabaseTarget();
  const args = parseArgs(process.argv.slice(2));
  if (!args.yes) {
    console.error(`Refusing to wipe. Set CONFIRM=${CONFIRM} or pass --yes, plus --all or --org=<slug>.`);
    process.exit(1);
  }
  if (!args.all && !args.slug) {
    console.error('Pass --all or --org=<slug>.');
    process.exit(1);
  }

  await prisma.$connect();
  if (args.all) {
    console.info('Wiping operational data for every organization…');
    await wipeOperational();
    const kept = await resetIntegrationProgress();
    console.info(`Done. Admin users, integrations, API keys, and settings were kept.`);
    return;
  }

  const org = await prisma.organization.findUnique({
    where: { slug: args.slug! },
    select: { id: true, name: true, slug: true },
  });
  if (!org) {
    console.error(`Organization slug not found: ${args.slug}`);
    process.exit(1);
  }
  console.info(`Wiping operational data for ${org.name} (${org.slug})…`);
  await wipeOperational(org.id);
  const kept = await resetIntegrationProgress(org.id);
  console.info(`Done. Admin users, integrations, API keys, and settings were kept.`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
