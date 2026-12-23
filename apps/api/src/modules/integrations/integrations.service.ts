import { Inject, Injectable } from '@nestjs/common';
import { loadEnv } from '@qrew/config';
import {
  DEFAULT_SUBMISSION_STAGES,
  INTEGRATION_PROVIDERS,
  type HumandSyncResult,
  type IntegrationProviderKey,
  type IntegrationRecord,
  type IntegrationSaveInput,
  type IntegrationTestResult,
  type MigrationSkipDownload,
  type TargetRecruitInspectResult,
  type TargetRecruitSyncResult,
} from '@qrew/types';
import { validationError } from '../../common/app.exception.js';
import {
  hasWorkBudget,
  invocationDeadlineMs,
  isServerlessInvocation,
} from '../../common/invocation-deadline.js';
import { newId } from '../../common/ids.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { SecretBox } from '../storage/secret-box.js';
import { TimesheetService } from '../timesheets/timesheet.service.js';
import { ErrorLogService } from '../error-log/error-log.service.js';
import { HumandClient, normalizeHumandBaseUrl } from './humand-client.js';
import { buildHumandProgress } from './humand-progress.js';
import {
  anyJobRunning,
  jobFlagOn,
  jobForHumand,
  jobForTrStep,
  jobShouldTick,
  parseIntegrationJobKey,
  startJobPatch,
  stopJobPatch,
  type HumandJobName,
  type IntegrationJobDef,
  type TrJobName,
} from './integration-jobs.js';
import {
  kickCronPath,
  nextSyncLockUntil,
  syncLockHeld,
  waitUntilOrVoid,
} from './sync-continuation.js';
import { migrationSkipCsv, type MigrationSkipItem } from './migration-skip-report.js';
import {
  mapHumandTimeOff,
  mapHumandUser,
  matchHolidayCalendarId,
  membershipStatusFromHumand,
  mergeHumandMembershipRoles,
  parseStringMap,
  timeOffIsStale,
  type HumandTalentDraft,
} from './humand-map.js';
import {
  CLOSING_REPORT_SOBJECT_CANDIDATES,
  JOB_SOBJECT_CANDIDATES,
  TARGET_RECRUIT_OBJECTS,
  TIMESHEET_SOBJECT_CANDIDATES,
} from './target-recruit-inventory.js';
import { TargetRecruitClient } from './target-recruit-client.js';
import {
  applicantSobjects,
  closingReportSobjects,
  describeMissingTalentEmail,
  isNoiseSobject,
  jobSobjects,
  mapTargetRecruitAllocation,
  mapTargetRecruitApplicant,
  mapTargetRecruitHour,
  normalizeSalesforceInstanceUrl,
  parseOasSummary,
  redactSecret,
  timesheetHourSobjects,
} from './target-recruit-map.js';
import {
  buildTargetRecruitStepProgress,
  countSalesforceRecords,
  countSalesforceRecordsChangedSince,
  fetchAccounts,
  fetchApplicants,
  fetchClosingReports,
  fetchJobs,
  fetchTimesheetHours,
  lastSalesforceId,
  mapAccountRecords,
  mapDeliveryJobRecords,
  mapJobRecords,
  isSameArtDay,
  nextTargetRecruitCursor,
  markStepCountedComplete,
  numberSetting,
  parseTargetRecruitCursor,
  parseTargetRecruitSteps,
  TR_SYNC_STEP_META,
  upsertTargetRecruitAccount,
  upsertTargetRecruitCandidate,
  upsertTargetRecruitAllocationRow,
  upsertTargetRecruitDeliveryProject,
  upsertTargetRecruitHourRow,
  upsertTargetRecruitJob,
  type TargetRecruitSyncStep,
} from './target-recruit-sync.js';

const PROVIDERS = Object.values(INTEGRATION_PROVIDERS);

function isProvider(value: string): value is IntegrationProviderKey {
  return (PROVIDERS as string[]).includes(value);
}

function formatSyncSkipHint(
  skipped: Array<{ reason: string }>,
): string {
  if (skipped.length === 0) {
    return '';
  }
  const missingEmail = skipped.filter((item) => /no talent email/i.test(item.reason));
  if (missingEmail.length > 0) {
    const applicants = missingEmail.filter((item) => /^Applicant /i.test(item.reason)).length;
    const placements = missingEmail.filter((item) => /^Placement /i.test(item.reason)).length;
    const timesheets = missingEmail.filter((item) => /^Timesheet /i.test(item.reason)).length;
    const parts = [
      applicants ? `${applicants} applicant(s)` : null,
      placements ? `${placements} placement(s)` : null,
      timesheets ? `${timesheets} timesheet row(s)` : null,
    ].filter(Boolean);
    const label = parts.length > 0 ? parts.join(', ') : `${missingEmail.length} record(s)`;
    return ` ${label} skipped without email; sync continued. Example: ${missingEmail[0]?.reason}`;
  }
  return ` First issue: ${skipped[0]?.reason}`;
}

@Injectable()
export class IntegrationsService {
  private readonly targetRecruitSyncInflight = new Map<string, Promise<TargetRecruitSyncResult>>();

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SecretBox) private readonly secrets: SecretBox,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(TimesheetService) private readonly timesheets: TimesheetService,
    @Inject(ErrorLogService) private readonly errorLogs: ErrorLogService,
  ) {}

  async list(organizationId: string): Promise<IntegrationRecord[]> {
    const rows = await this.prisma.organizationIntegration.findMany({
      where: { organizationId },
    });
    const byProvider = new Map(rows.map((row) => [row.provider, row]));
    return PROVIDERS.map((provider) => this.toRecord(provider, byProvider.get(provider) ?? null));
  }

  async save(organizationId: string, actorUserId: string, input: IntegrationSaveInput): Promise<IntegrationRecord> {
    if (!isProvider(input.provider)) {
      throw validationError('Unknown integration.');
    }
    const existing = await this.prisma.organizationIntegration.findUnique({
      where: { organizationId_provider: { organizationId, provider: input.provider } },
    });
    const settings = this.mergeSettings(existing?.settings, input.settings);
    if (input.provider === INTEGRATION_PROVIDERS.TARGET_RECRUIT && settings.instanceUrl?.trim()) {
      settings.instanceUrl = normalizeSalesforceInstanceUrl(settings.instanceUrl);
    }
    const nextSecrets = this.mergeSecrets(existing?.encryptedSecrets ?? '', input.secrets);
    const enabled = input.enabled ?? existing?.enabled ?? true;

    const row = await this.prisma.organizationIntegration.upsert({
      where: { organizationId_provider: { organizationId, provider: input.provider } },
      create: {
        id: newId(),
        organizationId,
        provider: input.provider,
        enabled,
        settings,
        encryptedSecrets: nextSecrets,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      },
      update: {
        enabled,
        settings,
        encryptedSecrets: nextSecrets,
        updatedBy: actorUserId,
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'IntegrationUpdated',
      resourceType: 'integration',
      resourceId: row.id,
      metadata: { provider: input.provider, enabled },
    });
    return this.toRecord(input.provider, row);
  }

  async openSecrets(
    organizationId: string,
    provider: IntegrationProviderKey,
  ): Promise<Record<string, string> | null> {
    const row = await this.prisma.organizationIntegration.findUnique({
      where: { organizationId_provider: { organizationId, provider } },
    });
    if (!row?.enabled || !row.encryptedSecrets) {
      return null;
    }
    return this.readSecrets(row.encryptedSecrets);
  }

  async findGoogleSso(): Promise<{ clientId: string; clientSecret: string } | null> {
    const rows = await this.prisma.organizationIntegration.findMany({
      where: { provider: 'GOOGLE_SSO', enabled: true },
    });
    for (const row of rows) {
      const settings = this.asStringMap(row.settings);
      const secrets = this.readSecrets(row.encryptedSecrets);
      const clientId = settings.clientId?.trim() || secrets.clientId?.trim() || '';
      const clientSecret = secrets.clientSecret?.trim() || '';
      if (clientId && clientSecret) {
        return { clientId, clientSecret };
      }
    }
    return null;
  }

  async test(organizationId: string, provider: string): Promise<IntegrationTestResult> {
    if (!isProvider(provider)) {
      throw validationError('Unknown integration.');
    }
    const testedAt = new Date().toISOString();
    try {
      const message = await this.testProvider(organizationId, provider);
      return { ok: true, testedAt, message };
    } catch (error) {
      return {
        ok: false,
        testedAt,
        message: error instanceof Error ? error.message : 'Connection test failed.',
      };
    }
  }

  async syncAllHumandTenants(): Promise<HumandSyncResult[]> {
    const data = await this.tickIntegrationJobs(['humand.employees', 'humand.timeoff']);
    return data.filter((item): item is HumandSyncResult => 'usersFetched' in item);
  }

  async tickIntegrationJobs(keys: string[]): Promise<Array<HumandSyncResult | TargetRecruitSyncResult>> {
    const results: Array<HumandSyncResult | TargetRecruitSyncResult> = [];
    for (const raw of keys) {
      const job = parseIntegrationJobKey(raw);
      if (!job) {
        continue;
      }
      const rows = await this.prisma.organizationIntegration.findMany({
        where: { provider: job.provider, enabled: true },
        select: { organizationId: true, settings: true },
      });
      for (const row of rows) {
        const settings = this.asStringMap(row.settings);
        if (!jobShouldTick(settings, job, true)) {
          continue;
        }
        results.push(await this.runIntegrationJob(row.organizationId, null, job, { scheduled: true }));
      }
    }
    return results;
  }

  async startIntegrationJob(
    organizationId: string,
    actorUserId: string | null,
    jobKey: string,
  ): Promise<HumandSyncResult | TargetRecruitSyncResult> {
    const job = parseIntegrationJobKey(jobKey);
    if (!job) {
      throw validationError('Unknown integration job.');
    }
    return this.runIntegrationJob(organizationId, actorUserId, job, { enqueue: true, reset: true });
  }

  async stopIntegrationJob(
    organizationId: string,
    jobKey: string,
  ): Promise<HumandSyncResult | TargetRecruitSyncResult> {
    const job = parseIntegrationJobKey(jobKey);
    if (!job) {
      throw validationError('Unknown integration job.');
    }
    const row = await this.prisma.organizationIntegration.findUnique({
      where: { organizationId_provider: { organizationId, provider: job.provider } },
    });
    if (!row) {
      throw validationError('Integration is not configured.');
    }
    const settings = { ...this.asStringMap(row.settings), ...stopJobPatch(job) };
    if (job.provider === 'HUMAND') {
      settings.humandSyncRunning = anyJobRunning(settings, 'HUMAND') ? 'true' : 'false';
      settings.humandSyncLockUntil = '';
    } else {
      settings.trSyncRunning = anyJobRunning(settings, 'TARGET_RECRUIT') ? 'true' : 'false';
      settings.trSyncLockUntil = '';
    }
    settings.lastSyncMessage = `${job.label} stopped.`;
    settings.lastSyncAt = new Date().toISOString();
    await this.prisma.organizationIntegration.update({
      where: { id: row.id },
      data: { settings },
    });
    return job.provider === 'HUMAND'
      ? this.progressHumand(organizationId)
      : this.progressTargetRecruit(organizationId);
  }

  private async runIntegrationJob(
    organizationId: string,
    actorUserId: string | null,
    job: IntegrationJobDef,
    options: { scheduled?: boolean; enqueue?: boolean; reset?: boolean },
  ): Promise<HumandSyncResult | TargetRecruitSyncResult> {
    if (job.provider === 'HUMAND') {
      return this.syncHumand(organizationId, actorUserId, {
        scheduled: options.scheduled,
        enqueue: options.enqueue,
        reset: options.reset,
        job: job.humandJob,
      });
    }
    return this.syncTargetRecruit(organizationId, actorUserId, {
      enqueue: options.enqueue,
      reset: options.reset,
      steps: job.trStep ? [job.trStep] : undefined,
      job: job.trStep,
    });
  }

  async progressHumand(organizationId: string): Promise<HumandSyncResult> {
    const row = await this.prisma.organizationIntegration.findUnique({
      where: { organizationId_provider: { organizationId, provider: INTEGRATION_PROVIDERS.HUMAND } },
    });
    const settings = this.asStringMap(row?.settings);
    return buildHumandProgress(organizationId, settings, { ok: Boolean(row?.enabled) });
  }

  async syncHumand(
    organizationId: string,
    actorUserId: string | null,
    options: {
      search?: string;
      scheduled?: boolean;
      enqueue?: boolean;
      reset?: boolean;
      job?: HumandJobName;
    } = {},
  ): Promise<HumandSyncResult> {
    const empty: HumandSyncResult = buildHumandProgress(organizationId, {}, { ok: false, message: '' });
    const row = await this.prisma.organizationIntegration.findUnique({
      where: { organizationId_provider: { organizationId, provider: INTEGRATION_PROVIDERS.HUMAND } },
    });
    if (!row?.enabled) {
      return { ...empty, message: 'Humand is not enabled for this organization.' };
    }
    const settings = this.asStringMap(row.settings);
    const secrets = this.readSecrets(row.encryptedSecrets);
    const apiKey = secrets.apiKey?.trim() || '';
    if (!apiKey) {
      return { ...empty, message: 'Save a Humand API key first.' };
    }
    const client = new HumandClient(normalizeHumandBaseUrl(settings.baseUrl), apiKey);
    const deadline = invocationDeadlineMs();
    const onVercel = isServerlessInvocation();
    const pageSize = 50;
    const search = options.search?.trim() || '';
    const oneOff = Boolean(search);
    const activeJob = options.job ?? null;
    const employeesJob = jobForHumand('employees');
    const timeOffJob = jobForHumand('timeoff');
    const runEmployees =
      oneOff ||
      activeJob === 'employees' ||
      (!activeJob && this.jobEnabled(settings, 'jobEmployeesEnabled'));
    const runTimeOff =
      oneOff ||
      activeJob === 'timeoff' ||
      (!activeJob && this.jobEnabled(settings, 'jobTimeOffEnabled'));
    if (!runEmployees && !runTimeOff) {
      if (anyJobRunning(settings, 'HUMAND')) {
        Object.assign(settings, stopJobPatch(employeesJob), stopJobPatch(timeOffJob), {
          humandSyncRunning: 'false',
          lastSyncMessage: 'Humand jobs are disabled. Enable employee or time-off sync in Settings.',
        });
        await this.prisma.organizationIntegration.update({
          where: { id: row.id },
          data: { settings },
        });
      }
      return { ...empty, ok: true, message: 'Humand jobs are disabled. Enable employee or time-off sync in Settings.' };
    }
    if (options.enqueue) {
      const jobsToQueue = activeJob
        ? [jobForHumand(activeJob)]
        : [employeesJob, timeOffJob].filter(
            (job) =>
              (job.humandJob === 'employees' && runEmployees) ||
              (job.humandJob === 'timeoff' && runTimeOff),
          );
      for (const job of jobsToQueue) {
        Object.assign(settings, startJobPatch(job));
        if (options.reset && !oneOff) {
          if (job.humandJob === 'employees') {
            settings.humandCursorStep = 'employees';
            settings.humandEmployeesPage = '1';
            settings.humandCycleEmployees = '0';
            settings.humandTotalEmployees = '';
          } else {
            settings.humandTimeOffPage = '1';
            settings.humandCycleLeaveDays = '0';
            settings.humandCycleTimeOff = '0';
            settings.humandTotalTimeOff = '';
          }
        }
      }
      settings.humandCycleCompletedAt = '';
      settings.humandSkipCount = options.reset ? '0' : (settings.humandSkipCount ?? '0');
      if (options.reset) {
        settings.humandSkipCycleAt = new Date().toISOString();
      }
      settings.humandSyncRunning = 'true';
      settings.lastSyncAt = new Date().toISOString();
      settings.lastSyncMessage = `${jobsToQueue.map((job) => job.label).join(', ')} queued.`;
      await this.prisma.organizationIntegration.update({
        where: { id: row.id },
        data: { settings },
      });
      for (const job of jobsToQueue) {
        this.continueHumandInBackground(organizationId, actorUserId, job.humandJob);
      }
      return this.progressHumand(organizationId);
    }
    const thisJob = activeJob ? jobForHumand(activeJob) : runEmployees ? employeesJob : timeOffJob;
    if (jobFlagOn(settings, thisJob.cancelKey)) {
      Object.assign(settings, stopJobPatch(thisJob));
      settings.humandSyncRunning = anyJobRunning(settings, 'HUMAND') ? 'true' : 'false';
      await this.prisma.organizationIntegration.update({ where: { id: row.id }, data: { settings } });
      return this.progressHumand(organizationId);
    }
    if (syncLockHeld(settings, thisJob.lockKey)) {
      return this.progressHumand(organizationId);
    }
    const actor = actorUserId ?? row.updatedBy ?? row.createdBy ?? null;
    const calendars = await this.prisma.organizationHolidayCalendar.findMany({
      where: { organizationId },
      select: { id: true, name: true, countries: true },
    });
    const skipped: HumandSyncResult['skipped'] = [];
    let usersFetched = 0;
    let usersUpserted = 0;
    let timeOffFetched = 0;
    let leaveDaysImported = 0;
    let cycleEmployees = numberSetting(settings, 'humandCycleEmployees');
    let cycleLeaveDays = numberSetting(settings, 'humandCycleLeaveDays');
    let cycleTimeOff = numberSetting(settings, 'humandCycleTimeOff');
    const touchedSheets = new Set<string>();
    let timedOut = false;
    let halted = false;
    const withinBudget = () => !halted && hasWorkBudget(deadline);
    let cursorStep: 'employees' | 'timeoff' = oneOff
      ? 'employees'
      : activeJob === 'timeoff' || (!activeJob && settings.humandCursorStep === 'timeoff')
        ? 'timeoff'
        : 'employees';
    let employeesPage = Math.max(1, Number.parseInt(settings.humandEmployeesPage ?? '1', 10) || 1);
    let timeOffPage = Math.max(1, Number.parseInt(settings.humandTimeOffPage ?? '1', 10) || 1);
    if (oneOff) {
      employeesPage = 1;
      timeOffPage = 1;
      cursorStep = 'employees';
    }
    if (activeJob === 'employees') {
      cursorStep = 'employees';
    }
    if (activeJob === 'timeoff') {
      cursorStep = 'timeoff';
    }

    const persistCursor = async (message: string, running = true, complete = false, lock = running) => {
      const fresh = this.asStringMap(
        (
          await this.prisma.organizationIntegration.findUnique({
            where: { id: row.id },
            select: { settings: true },
          })
        )?.settings,
      );
      if (jobFlagOn(fresh, thisJob.cancelKey)) {
        halted = true;
        Object.assign(settings, fresh, stopJobPatch(thisJob), {
          lastSyncAt: new Date().toISOString(),
          lastSyncMessage: `${thisJob.label} stopped.`,
          humandSyncRunning: anyJobRunning({ ...fresh, ...stopJobPatch(thisJob) }, 'HUMAND')
            ? 'true'
            : 'false',
        });
        await this.prisma.organizationIntegration.update({
          where: { id: row.id },
          data: { settings },
        });
        return;
      }
      Object.assign(settings, fresh, {
        lastSyncAt: new Date().toISOString(),
        lastSyncMessage: message,
        humandCursorStep: cursorStep,
        humandEmployeesPage: String(employeesPage),
        humandTimeOffPage: String(timeOffPage),
        humandCycleEmployees: String(cycleEmployees),
        humandCycleLeaveDays: String(cycleLeaveDays),
        humandCycleTimeOff: String(cycleTimeOff),
        humandSkipCount: settings.humandSkipCount ?? fresh.humandSkipCount ?? '0',
        humandTotalEmployees: settings.humandTotalEmployees ?? '',
        humandTotalTimeOff: settings.humandTotalTimeOff ?? '',
        [thisJob.runningKey]: running && !complete ? 'true' : 'false',
        [thisJob.lockKey]: lock && running && !complete ? nextSyncLockUntil() : '',
        [thisJob.cancelKey]: 'false',
        humandSyncRunning:
          running && !complete
            ? 'true'
            : anyJobRunning({ ...fresh, [thisJob.runningKey]: 'false' }, 'HUMAND')
              ? 'true'
              : 'false',
        ...(complete && activeJob !== 'employees' && activeJob !== 'timeoff'
          ? { humandCycleCompletedAt: new Date().toISOString() }
          : {}),
      });
      await this.prisma.organizationIntegration.update({
        where: { id: row.id },
        data: { settings },
      });
    };

    await persistCursor('Humand sync in progress…');

    try {
      const syncedEmails: string[] = [];
      if (runEmployees && cursorStep === 'employees') {
        let fetchedAPage = false;
        while (true) {
          if (fetchedAPage && !withinBudget()) {
            timedOut = true;
            break;
          }
          const batch = await client.getUsers(employeesPage, pageSize, search || undefined);
          fetchedAPage = true;
          if (batch.count > 0) {
            settings.humandTotalEmployees = String(batch.count);
          } else if (batch.users.length > 0) {
            const seen = (employeesPage - 1) * pageSize + batch.users.length;
            settings.humandTotalEmployees = String(
              Math.max(numberSetting(settings, 'humandTotalEmployees'), seen),
            );
          }
          await persistCursor(
            `Counted ${settings.humandTotalEmployees || batch.users.length} Humand employees. Migrating ${cycleEmployees}…`,
          );
          usersFetched += batch.users.length;
          for (const raw of batch.users) {
            if (usersUpserted > 0 && !withinBudget()) {
              timedOut = true;
              break;
            }
            const draft = mapHumandUser(raw);
            if (!draft) {
              const rawRecord = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
              skipped.push({
                email: typeof rawRecord.email === 'string' ? rawRecord.email : '',
                reason: `Could not map Humand user ${rawRecord.id ?? 'unknown'} (missing work email).`,
              });
              continue;
            }
            await this.upsertHumandTalent(organizationId, actor, draft, calendars, settings);
            usersUpserted += 1;
            cycleEmployees += 1;
            syncedEmails.push(draft.employeeInternalId ?? draft.email);
            if (onVercel || usersUpserted % 2 === 0) {
              await persistCursor(
                `Migrating employees ${cycleEmployees} of ${settings.humandTotalEmployees || '…'}.`,
              );
            }
          }
          const employeesDone =
            batch.users.length === 0 || employeesPage * pageSize >= batch.count || batch.users.length < pageSize;
          if (employeesDone) {
            if (withinBudget()) {
              const orphans = await this.prisma.talentProfile.findMany({
                where: { organizationId, deletedAt: null, userId: null },
                select: { email: true, firstName: true, lastName: true, userId: true, status: true },
                take: 20,
              });
              await this.ensureTalentLoginUsers(organizationId, actor, orphans);
            }
            employeesPage = 1;
            if (activeJob === 'employees' || !runTimeOff || oneOff) {
              cursorStep = 'employees';
            } else {
              cursorStep = 'timeoff';
              if (onVercel) {
                timedOut = true;
              }
            }
            break;
          }
          if (timedOut || !withinBudget()) {
            timedOut = true;
            break;
          }
          employeesPage += 1;
        }
        if (withinBudget()) {
          await this.resolveHumandManagers(organizationId, actor, settings, withinBudget);
        } else {
          timedOut = true;
        }
        if (search && usersFetched === 0) {
          skipped.push({ email: search, reason: 'No Humand users matched this search.' });
          if (search.includes('@')) {
            syncedEmails.push(search.toLowerCase());
          }
        }
      }

      const cutoff = new Date();
      cutoff.setUTCDate(cutoff.getUTCDate() - 90);
      const cutoffIso = cutoff.toISOString().slice(0, 10);
      const timeOffSubjects = oneOff ? [...new Set(syncedEmails)] : [undefined];
      if (
        runTimeOff &&
        cursorStep === 'timeoff' &&
        (activeJob === 'timeoff' || !onVercel || oneOff || usersFetched === 0)
      ) {
        cursorStep = 'timeoff';
        subjectLoop: for (const employeeInternalId of timeOffSubjects) {
          let stalePages = 0;
          while (withinBudget()) {
            const batch = await client.getTimeOffRequests(timeOffPage, pageSize, employeeInternalId);
            if (batch.count > 0) {
              settings.humandTotalTimeOff = String(batch.count);
            }
            timeOffFetched += batch.items.length;
            let staleOnPage = 0;
            for (const raw of batch.items) {
              if (!withinBudget()) {
                timedOut = true;
                break;
              }
              const draft = mapHumandTimeOff(raw);
              if (!draft) {
                cycleTimeOff += 1;
                continue;
              }
              cycleTimeOff += 1;
              if (timeOffIsStale(draft, cutoffIso)) {
                staleOnPage += 1;
                continue;
              }
              const applied = await this.timesheets.applyLeaveRange(organizationId, actor, draft);
              leaveDaysImported += applied.importedDays;
              cycleLeaveDays += applied.importedDays;
              for (const id of applied.timesheetIds) {
                touchedSheets.add(id);
              }
              skipped.push(...applied.skipped);
            }
            stalePages = staleOnPage === batch.items.length && batch.items.length > 0 ? stalePages + 1 : 0;
            const timeOffDone =
              batch.items.length === 0 || timeOffPage >= batch.totalPages || stalePages >= 2;
            if (timeOffDone) {
              timeOffPage = 1;
              cursorStep = 'employees';
              employeesPage = 1;
              break;
            }
            await persistCursor(
              `Migrating time-off ${cycleTimeOff} of ${settings.humandTotalTimeOff || '…'}.`,
            );
            timeOffPage += 1;
            if (onVercel || !withinBudget()) {
              timedOut = true;
              break subjectLoop;
            }
          }
          if (!withinBudget()) {
            timedOut = true;
            break;
          }
        }
      }

      if (!withinBudget()) {
        timedOut = true;
      }

      const lastSyncMessage = halted
        ? `${thisJob.label} stopped.`
        : timedOut
          ? `Partial ${thisJob.label} this pass. Continues in the background.`
          : `Synced ${cycleEmployees} employees and ${cycleLeaveDays} leave day(s).`;
      await this.persistMigrationIssues(organizationId, actor, 'humand', cursorStep, skipped, settings);
      await persistCursor(lastSyncMessage, timedOut && !halted, !timedOut && !halted, false);
      if (timedOut && !halted) {
        kickCronPath(thisJob.cronPath);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Humand sync failed.';
      const retryable = /timed out|abort|network|ECONNRESET|ETIMEDOUT/i.test(message);
      await this.persistMigrationIssues(organizationId, actor, 'humand', cursorStep, skipped, settings).catch(
        () => undefined,
      );
      await persistCursor(`Humand sync stopped: ${message}.`, retryable).catch(() => undefined);
      return buildHumandProgress(organizationId, settings, {
        ok: false,
        skipped,
        usersFetched,
        usersUpserted,
        timeOffFetched,
        leaveDaysImported,
        timedOut: retryable,
        running: retryable,
        message,
      });
    }

    const message = timedOut
      ? `Partial Humand sync (${cycleEmployees} employees, ${cycleLeaveDays} leave days) this pass. Continues in the background.`
      : `Humand synced ${cycleEmployees} employees and ${cycleLeaveDays} leave day(s) across ${touchedSheets.size} timesheet(s).`;

    await this.audit.record({
      organizationId,
      actorUserId: actor,
      action: 'HumandSynced',
      resourceType: 'integration',
      resourceId: row.id,
      metadata: { usersUpserted, leaveDaysImported, timedOut },
    });

    return buildHumandProgress(organizationId, settings, {
      usersFetched,
      usersUpserted: cycleEmployees,
      timeOffFetched,
      leaveDaysImported: cycleLeaveDays,
      affectedTimesheets: touchedSheets.size,
      skipped: skipped.slice(0, 50),
      timedOut,
      running: timedOut && !halted,
      message,
    });
  }

  async syncAllTargetRecruitTenants(): Promise<TargetRecruitSyncResult[]> {
    const data = await this.tickIntegrationJobs([
      'tr.accounts',
      'tr.jobs',
      'tr.applicants',
      'tr.allocations',
      'tr.hours',
    ]);
    return data.filter((item): item is TargetRecruitSyncResult => 'jobsFetched' in item);
  }

  async progressTargetRecruit(organizationId: string): Promise<TargetRecruitSyncResult> {
    const row = await this.prisma.organizationIntegration.findUnique({
      where: { organizationId_provider: { organizationId, provider: INTEGRATION_PROVIDERS.TARGET_RECRUIT } },
    });
    const settings = this.asStringMap(row?.settings);
    const cursor = parseTargetRecruitCursor(settings);
    const running = anyJobRunning(settings, 'TARGET_RECRUIT') || settings.trSyncRunning === 'true';
    const stepsToRun = parseTargetRecruitSteps(settings.trSyncSteps);
    const lastStep = stepsToRun[stepsToRun.length - 1] ?? 'hours';
    const cycleDone = !running && Boolean(settings[TR_SYNC_STEP_META[lastStep].completedKey]);
    return {
      ok: Boolean(row?.enabled),
      organizationId,
      jobsFetched: 0,
      jobsUpserted: numberSetting(settings, 'trDoneJobs'),
      candidatesFetched: 0,
      candidatesUpserted: numberSetting(settings, 'trDoneApplicants'),
      accountsFetched: 0,
      accountsUpserted: numberSetting(settings, 'trDoneAccounts'),
      allocationsFetched: 0,
      allocationsUpserted: numberSetting(settings, 'trDoneAllocations'),
      hoursFetched: 0,
      hoursUpserted: numberSetting(settings, 'trDoneHours'),
      skipped: [],
      skipCount: numberSetting(settings, 'trSkipCount'),
      timedOut: running,
      cycleDone,
      running,
      currentStep: cursor.step,
      steps: buildTargetRecruitStepProgress({
        settings,
        currentStep: cursor.step,
        cycleDone,
        skipped: [],
      }),
      message: settings.lastSyncMessage || (running ? 'Sync all is running in the background.' : ''),
    };
  }

  async syncTargetRecruit(
    organizationId: string,
    actorUserId: string | null,
    options: { reset?: boolean; enqueue?: boolean; steps?: string[]; job?: TrJobName } = {},
  ): Promise<TargetRecruitSyncResult> {
    const inflightKey = `${organizationId}:${options.job ?? options.steps?.join(',') ?? 'all'}`;
    const inflight = this.targetRecruitSyncInflight.get(inflightKey);
    if (inflight) {
      return inflight;
    }
    const run = this.runTargetRecruitSync(organizationId, actorUserId, options).finally(() => {
      this.targetRecruitSyncInflight.delete(inflightKey);
    });
    this.targetRecruitSyncInflight.set(inflightKey, run);
    return run;
  }

  private async runTargetRecruitSync(
    organizationId: string,
    actorUserId: string | null,
    options: { reset?: boolean; enqueue?: boolean; steps?: string[]; job?: TrJobName } = {},
  ): Promise<TargetRecruitSyncResult> {
    const empty: TargetRecruitSyncResult = {
      ok: false,
      organizationId,
      jobsFetched: 0,
      jobsUpserted: 0,
      candidatesFetched: 0,
      candidatesUpserted: 0,
      accountsFetched: 0,
      accountsUpserted: 0,
      allocationsFetched: 0,
      allocationsUpserted: 0,
      hoursFetched: 0,
      hoursUpserted: 0,
      skipped: [],
      skipCount: 0,
      timedOut: false,
      cycleDone: false,
      running: false,
      currentStep: 'accounts',
      steps: buildTargetRecruitStepProgress({
        settings: {},
        currentStep: 'accounts',
        cycleDone: false,
        skipped: [],
      }),
      message: '',
    };
    const row = await this.prisma.organizationIntegration.findUnique({
      where: { organizationId_provider: { organizationId, provider: INTEGRATION_PROVIDERS.TARGET_RECRUIT } },
    });
    if (!row?.enabled) {
      return { ...empty, message: 'TargetRecruit is not enabled for this organization.' };
    }
    const settings = this.asStringMap(row.settings);
    const secrets = this.readSecrets(row.encryptedSecrets);
    const apiKey = secrets.apiKey?.trim() || '';
    const apiSecret = secrets.apiSecret?.trim() || '';
    if (!apiKey) {
      return { ...empty, message: 'Save a Salesforce API key first.' };
    }
    if (!apiSecret) {
      return { ...empty, message: 'Save a Salesforce API secret first.' };
    }
    let instanceUrl: string;
    try {
      instanceUrl = normalizeSalesforceInstanceUrl(settings.instanceUrl);
    } catch (error) {
      return { ...empty, message: error instanceof Error ? error.message : 'Invalid instance URL.' };
    }
    const client = new TargetRecruitClient(instanceUrl, apiKey, fetch, 12_000, apiSecret);
    const summary = parseOasSummary(settings.oasSummary);
    const deadline = invocationDeadlineMs();
    const actor = actorUserId ?? row.updatedBy ?? row.createdBy ?? null;
    const skipped: TargetRecruitSyncResult['skipped'] = [];
    let jobsFetched = 0;
    let jobsUpserted = 0;
    let accountsFetched = 0;
    let accountsUpserted = 0;
    let allocationsFetched = 0;
    let allocationsUpserted = 0;
    let hoursFetched = 0;
    let hoursUpserted = 0;
    let candidatesFetched = 0;
    let candidatesUpserted = 0;
    const unchangedSteps: string[] = [];
    let timedOut = false;
    const accountIds = new Map<string, string>();
    const projectIds = new Map<string, string>();
    const jobIds = new Map<string, string>();
    let accountsLoaded = false;
    let projectsLoaded = false;
    let jobsLoaded = false;
    const loadExternalIndex = async (
      kind: 'accounts' | 'projects' | 'jobs',
    ) => {
      if (kind === 'accounts') {
        if (accountsLoaded) {
          return;
        }
        accountsLoaded = true;
        const rows = await this.prisma.account.findMany({
          where: { organizationId, externalId: { not: null }, deletedAt: null },
          select: { id: true, externalId: true },
        });
        for (const row of rows) {
          if (row.externalId) {
            accountIds.set(row.externalId, row.id);
          }
        }
        return;
      }
      if (kind === 'projects') {
        if (projectsLoaded) {
          return;
        }
        projectsLoaded = true;
        const rows = await this.prisma.deliveryProject.findMany({
          where: { organizationId, externalId: { not: null }, deletedAt: null },
          select: { id: true, externalId: true },
        });
        for (const row of rows) {
          if (row.externalId) {
            projectIds.set(row.externalId, row.id);
          }
        }
        return;
      }
      if (jobsLoaded) {
        return;
      }
      jobsLoaded = true;
      const rows = await this.prisma.job.findMany({
        where: { organizationId, externalId: { not: null }, deletedAt: null },
        select: { id: true, externalId: true },
      });
      for (const row of rows) {
        if (row.externalId) {
          jobIds.set(row.externalId, row.id);
        }
      }
    };

    const failStep = (externalId: string, error: unknown, fallback: string) => {
      skipped.push({
        externalId,
        reason: redactSecret(error instanceof Error ? error.message : fallback, apiKey),
      });
    };

    let halted = false;
    const withinBudget = () => !halted && hasWorkBudget(deadline);
    const thisTrJob = options.job ? jobForTrStep(options.job) : null;
    const stepsToRun = thisTrJob
      ? [thisTrJob.trStep!]
      : parseTargetRecruitSteps(options.steps ?? options.job ?? settings.trSyncSteps);
    if (!thisTrJob) {
      settings.trSyncSteps = stepsToRun.join(',');
    }
    let cursor: { step: TargetRecruitSyncStep; afterId: string; cycleDone?: boolean } = {
      ...(options.reset || thisTrJob
        ? {
            step: thisTrJob?.trStep ?? stepsToRun[0] ?? 'accounts',
            afterId: options.reset ? '' : parseTargetRecruitCursor(settings).afterId,
          }
        : parseTargetRecruitCursor(settings)),
      cycleDone: false,
    };
    if (thisTrJob && parseTargetRecruitCursor(settings).step !== thisTrJob.trStep) {
      cursor.afterId = options.reset ? '' : settings[`trCursorAfterId_${thisTrJob.trStep}`] ?? '';
    }
    const jobsToQueue = options.enqueue
      ? thisTrJob
        ? [thisTrJob]
        : stepsToRun.map((step) => jobForTrStep(step))
      : [];
    if (options.enqueue) {
      for (const job of jobsToQueue) {
        Object.assign(settings, startJobPatch(job));
        if (options.reset) {
          const meta = TR_SYNC_STEP_META[job.trStep!];
          settings[meta.doneKey] = '0';
          settings[meta.completedKey] = '';
          settings[meta.totalKey] = '';
          settings[`trCursorAfterId_${job.trStep}`] = '';
        }
      }
      settings.trSyncRunning = 'true';
      if (options.reset) {
        settings.trSkipCount = '0';
        settings.trSkipCycleAt = new Date().toISOString();
        cursor.afterId = '';
      }
      settings.lastSyncAt = new Date().toISOString();
      settings.lastSyncMessage = `${jobsToQueue.map((job) => job.label).join(', ')} queued.`;
      await this.prisma.organizationIntegration.update({
        where: { id: row.id },
        data: { settings: { ...settings, instanceUrl } },
      });
      for (const job of jobsToQueue) {
        this.continueTargetRecruitInBackground(organizationId, actorUserId, job.trStep);
      }
      return this.progressTargetRecruit(organizationId);
    }
    const activeTrJob = thisTrJob ?? jobForTrStep(cursor.step);
    if (jobFlagOn(settings, activeTrJob.cancelKey)) {
      Object.assign(settings, stopJobPatch(activeTrJob));
      settings.trSyncRunning = anyJobRunning(settings, 'TARGET_RECRUIT') ? 'true' : 'false';
      await this.prisma.organizationIntegration.update({
        where: { id: row.id },
        data: { settings },
      });
      return this.progressTargetRecruit(organizationId);
    }
    if (syncLockHeld(settings, activeTrJob.lockKey)) {
      return this.progressTargetRecruit(organizationId);
    }
    const startedDone = {
      jobs: numberSetting(settings, 'trDoneJobs'),
      applicants: numberSetting(settings, 'trDoneApplicants'),
      allocations: numberSetting(settings, 'trDoneAllocations'),
      hours: numberSetting(settings, 'trDoneHours'),
      accounts: numberSetting(settings, 'trDoneAccounts'),
    };
    const persistProgress = async (message: string, running = true, lock = running) => {
      const fresh = this.asStringMap(
        (
          await this.prisma.organizationIntegration.findUnique({
            where: { id: row.id },
            select: { settings: true },
          })
        )?.settings,
      );
      if (jobFlagOn(fresh, activeTrJob.cancelKey)) {
        halted = true;
        Object.assign(settings, fresh, stopJobPatch(activeTrJob), {
          lastSyncAt: new Date().toISOString(),
          lastSyncMessage: `${activeTrJob.label} stopped.`,
          trSyncRunning: anyJobRunning({ ...fresh, ...stopJobPatch(activeTrJob) }, 'TARGET_RECRUIT')
            ? 'true'
            : 'false',
        });
        await this.prisma.organizationIntegration.update({
          where: { id: row.id },
          data: { settings },
        });
        return;
      }
      const still = running && !cursor.cycleDone && !halted;
      Object.assign(settings, fresh, {
        trDoneJobs: String(startedDone.jobs + jobsUpserted),
        trDoneApplicants: String(startedDone.applicants + candidatesUpserted),
        trDoneAllocations: String(startedDone.allocations + allocationsUpserted),
        trDoneHours: String(startedDone.hours + hoursUpserted),
        trDoneAccounts: String(startedDone.accounts + accountsUpserted),
        [activeTrJob.runningKey]: still ? 'true' : 'false',
        [activeTrJob.lockKey]: lock && still ? nextSyncLockUntil() : '',
        [activeTrJob.cancelKey]: 'false',
        [`trCursorAfterId_${cursor.step}`]: cursor.afterId,
        trSyncRunning: anyJobRunning(
          { ...fresh, [activeTrJob.runningKey]: still ? 'true' : 'false' },
          'TARGET_RECRUIT',
        )
          ? 'true'
          : 'false',
        trCursorStep: cursor.step,
        trCursorAfterId: cursor.afterId,
        lastSyncAt: new Date().toISOString(),
        lastSyncMessage: message,
        instanceUrl,
      });
      await this.prisma.organizationIntegration.update({
        where: { id: row.id },
        data: { settings },
      });
    };
    await persistProgress(`${activeTrJob.label} in progress…`);
    let describedSobjects: string[] = (settings.trQueryableSobjects ?? '')
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean);
    const needSobjectCatalog =
      describedSobjects.length === 0 ||
      stepsToRun.some((step) => !settings[TR_SYNC_STEP_META[step].sobjectKey]);
    if (needSobjectCatalog && withinBudget()) {
      try {
        describedSobjects = await client.listQueryableSobjects();
        if (describedSobjects.length > 0) {
          settings.trQueryableSobjects = describedSobjects.join(',');
        }
      } catch (error) {
        failStep(
          'sobjects',
          error,
          'Could not list Salesforce sObjects. Check API access for the connected user.',
        );
      }
    }
    let talentByEmail: Map<string, string> | null = null;

    const loadTalentIndex = async () => {
      if (talentByEmail) {
        return talentByEmail;
      }
      const talents = await this.prisma.talentProfile.findMany({
        where: { organizationId, deletedAt: null },
        select: {
          id: true,
          email: true,
          personalEmail: true,
        },
      });
      talentByEmail = new Map();
      for (const item of talents) {
        if (item.email.includes('@')) {
          talentByEmail.set(item.email.toLowerCase().trim(), item.id);
        }
        const personal = item.personalEmail?.trim().toLowerCase();
        if (personal?.includes('@') && !talentByEmail.has(personal)) {
          talentByEmail.set(personal, item.id);
        }
      }
      return talentByEmail;
    };

    try {
      if (!withinBudget()) {
        timedOut = true;
      } else {
        const needCounts =
          options.reset || stepsToRun.some((step) => !settings[TR_SYNC_STEP_META[step].totalKey]);
        if (needCounts) {
          const applyCount = (
            step: TargetRecruitSyncStep,
            counted: { sobject: string | null; total: number | null },
          ) => {
            const meta = TR_SYNC_STEP_META[step];
            if (counted.sobject) {
              settings[meta.sobjectKey] = counted.sobject;
            }
            settings[meta.totalKey] = counted.total == null ? '' : String(counted.total);
          };
          for (const step of stepsToRun) {
            if (!options.reset && settings[TR_SYNC_STEP_META[step].totalKey]) {
              continue;
            }
            if (step === 'jobs') {
              applyCount(step, await countSalesforceRecords(client, jobSobjects(summary, describedSobjects)));
            } else if (step === 'applicants') {
              applyCount(
                step,
                await countSalesforceRecords(client, applicantSobjects(summary, describedSobjects)),
              );
            } else if (step === 'allocations') {
              applyCount(
                step,
                await countSalesforceRecords(client, closingReportSobjects(summary, describedSobjects)),
              );
            } else if (step === 'hours') {
              applyCount(
                step,
                await countSalesforceRecords(client, timesheetHourSobjects(summary, describedSobjects)),
              );
            } else {
              applyCount(step, await countSalesforceRecords(client, ['Account']));
            }
            await persistProgress(
              `Counted ${settings[TR_SYNC_STEP_META[step].totalKey] || '…'} ${TR_SYNC_STEP_META[step].label.toLowerCase()}.`,
            );
            if (!withinBudget()) {
              timedOut = true;
              break;
            }
          }
        }
        const onVercel = Boolean(process.env.VERCEL);
        let stepsThisRun = 0;
        while (withinBudget()) {
          const step: TargetRecruitSyncStep = cursor.step;
          if (!cursor.afterId) {
            const meta = TR_SYNC_STEP_META[step];
            const sobject = settings[meta.sobjectKey];
            const completedAt = settings[meta.completedKey];
            if (sobject && completedAt && isSameArtDay(completedAt)) {
              const changed = await countSalesforceRecordsChangedSince(client, sobject, completedAt);
              if (changed === 0) {
                unchangedSteps.push(meta.label);
                markStepCountedComplete(settings, meta);
                cursor = nextTargetRecruitCursor(step, 0, '', undefined, stepsToRun);
                if (cursor.cycleDone) {
                  break;
                }
                continue;
              }
            }
          }
          let fetched = 0;
          let lastId = cursor.afterId;
          try {
            if (step === 'jobs') {
              await loadExternalIndex('accounts');
              const jobs = await fetchJobs(client, summary, deadline, cursor.afterId, describedSobjects);
              fetched = jobs.fetched;
              timedOut = timedOut || jobs.timedOut;
              lastId = lastSalesforceId(jobs.records) || lastId;
              const recruitingJobs = mapJobRecords(jobs.records);
              const deliveryJobs = mapDeliveryJobRecords(jobs.records);
              if (jobs.records.length > 0 && deliveryJobs.length === 0) {
                skipped.push({
                  externalId: lastId || 'AVTRRT__Job__c',
                  reason: `Salesforce returned ${jobs.records.length} job(s) but none mapped (missing Id or Name/title).`,
                });
              }
              const byExternal = new Map<
                string,
                { recruiting?: (typeof recruitingJobs)[number]; delivery?: (typeof deliveryJobs)[number] }
              >();
              for (const draft of recruitingJobs) {
                byExternal.set(draft.externalId, { ...(byExternal.get(draft.externalId) ?? {}), recruiting: draft });
              }
              for (const draft of deliveryJobs) {
                byExternal.set(draft.externalId, { ...(byExternal.get(draft.externalId) ?? {}), delivery: draft });
              }
              for (const [externalId, pair] of byExternal) {
                if (!withinBudget()) {
                  timedOut = true;
                  lastId = externalId;
                  break;
                }
                const accountExternalId =
                  pair.recruiting?.accountExternalId ?? pair.delivery?.accountExternalId ?? null;
                const accountId = accountExternalId ? accountIds.get(accountExternalId) ?? null : null;
                const outcomes = await Promise.allSettled([
                  pair.recruiting
                    ? upsertTargetRecruitJob(
                        this.prisma as never,
                        organizationId,
                        actor,
                        pair.recruiting,
                        accountId,
                      ).then((saved) => {
                        jobIds.set(pair.recruiting!.externalId, saved.id);
                      })
                    : Promise.resolve(),
                  pair.delivery
                    ? upsertTargetRecruitDeliveryProject(
                        this.prisma as never,
                        organizationId,
                        actor,
                        pair.delivery,
                        accountId,
                      ).then((id) => {
                        projectIds.set(pair.delivery!.externalId, id);
                        jobsUpserted += 1;
                      })
                    : Promise.resolve(),
                ]);
                for (const outcome of outcomes) {
                  if (outcome.status === 'rejected') {
                    skipped.push({
                      externalId,
                      reason: redactSecret(
                        outcome.reason instanceof Error ? outcome.reason.message : 'Job upsert failed.',
                        apiKey,
                      ),
                    });
                  }
                }
                if (pair.delivery) {
                  jobsFetched += 1;
                }
                lastId = externalId;
              }
            } else if (step === 'applicants') {
              await loadExternalIndex('jobs');
              const page = await fetchApplicants(
                client,
                summary,
                deadline,
                cursor.afterId,
                describedSobjects,
              );
              fetched = page.fetched;
              timedOut = timedOut || page.timedOut;
              lastId = lastSalesforceId(page.records) || lastId;
              const firstStage = DEFAULT_SUBMISSION_STAGES[0]?.key ?? 'SOURCED';
              const pipeline = await this.prisma.submissionPipelineStage.findMany({
                where: { organizationId },
                select: { key: true },
              });
              const stageKeys = new Set(pipeline.map((item) => item.key));
              for (const raw of page.records) {
                const draft = mapTargetRecruitApplicant(raw);
                if (!draft) {
                  skipped.push({
                    externalId: lastSalesforceId([raw]) || 'applicant',
                    reason: describeMissingTalentEmail(raw).replace(/^Placement /, 'Applicant '),
                  });
                  continue;
                }
                if (!withinBudget()) {
                  timedOut = true;
                  lastId = draft.externalId;
                  break;
                }
                candidatesFetched += 1;
                lastId = draft.externalId;
                const upserted = await upsertTargetRecruitCandidate(
                  this.prisma as never,
                  organizationId,
                  actor,
                  draft.candidate,
                );
                if (upserted === 'skipped-employee') {
                  continue;
                }
                const candidate = await this.prisma.candidate.findFirst({
                  where: { organizationId, email: draft.candidate.email, deletedAt: null },
                  select: { id: true },
                });
                const jobId = draft.jobExternalId ? jobIds.get(draft.jobExternalId) ?? null : null;
                if (!candidate) {
                  skipped.push({
                    email: draft.candidate.email,
                    externalId: draft.externalId,
                    reason: 'Could not upsert recruiting candidate.',
                  });
                  continue;
                }
                if (!jobId) {
                  candidatesUpserted += 1;
                  continue;
                }
                const stageKey = stageKeys.has(draft.stageKey) ? draft.stageKey : firstStage;
                const existing = await this.prisma.submission.findFirst({
                  where: { organizationId, candidateId: candidate.id, jobId, deletedAt: null },
                  select: { id: true },
                });
                if (!existing) {
                  await this.prisma.submission.create({
                    data: {
                      id: newId(),
                      organizationId,
                      candidateId: candidate.id,
                      jobId,
                      stageKey,
                      createdBy: actor,
                      updatedBy: actor,
                    },
                  });
                }
                candidatesUpserted += 1;
              }
            } else if (step === 'allocations') {
              await loadExternalIndex('projects');
              const emails = await loadTalentIndex();
              const reports = await fetchClosingReports(
                client,
                summary,
                deadline,
                cursor.afterId,
                describedSobjects,
              );
              fetched = reports.fetched;
              timedOut = timedOut || reports.timedOut;
              lastId = lastSalesforceId(reports.records) || lastId;
              for (const raw of reports.records) {
                const draft = mapTargetRecruitAllocation(raw);
                if (!draft) {
                  continue;
                }
                if (!withinBudget()) {
                  timedOut = true;
                  lastId = draft.externalId;
                  break;
                }
                allocationsFetched += 1;
                lastId = draft.externalId;
                if (!draft.talentEmail) {
                  skipped.push({
                    externalId: draft.externalId,
                    reason: describeMissingTalentEmail(raw),
                  });
                  continue;
                }
                const talentProfileId = await this.ensureTalentFromSalesforcePlacement(
                  organizationId,
                  actor,
                  draft,
                  emails,
                );
                if (!talentProfileId) {
                  skipped.push({
                    email: draft.talentEmail,
                    externalId: draft.externalId,
                    reason: 'Could not create a talent profile for this placement email.',
                  });
                  continue;
                }
                const projectId = draft.jobExternalId ? projectIds.get(draft.jobExternalId) ?? null : null;
                try {
                  await upsertTargetRecruitAllocationRow(
                    this.prisma as never,
                    organizationId,
                    actor,
                    draft,
                    talentProfileId,
                    projectId,
                  );
                  allocationsUpserted += 1;
                } catch (error) {
                  skipped.push({
                    email: draft.talentEmail,
                    externalId: draft.externalId,
                    reason: redactSecret(
                      error instanceof Error ? error.message : 'Allocation upsert failed.',
                      apiKey,
                    ),
                  });
                }
              }
            } else if (step === 'hours') {
              await loadExternalIndex('projects');
              const emails = await loadTalentIndex();
              const hours = await fetchTimesheetHours(
                client,
                summary,
                deadline,
                cursor.afterId,
                describedSobjects,
              );
              fetched = hours.fetched;
              timedOut = timedOut || hours.timedOut;
              lastId = lastSalesforceId(hours.records) || lastId;
              for (const raw of hours.records) {
                const draft = mapTargetRecruitHour(raw);
                if (!draft) {
                  continue;
                }
                if (!withinBudget()) {
                  timedOut = true;
                  lastId = draft.externalId;
                  break;
                }
                hoursFetched += 1;
                lastId = draft.externalId;
                if (!draft.talentEmail) {
                  skipped.push({
                    externalId: draft.externalId,
                    reason: describeMissingTalentEmail(raw).replace(/^Placement /, 'Timesheet '),
                  });
                  continue;
                }
                const talentProfileId = await this.ensureTalentFromSalesforcePlacement(
                  organizationId,
                  actor,
                  {
                    talentEmail: draft.talentEmail,
                    talentFirstName: null,
                    talentLastName: null,
                    externalId: draft.externalId,
                  },
                  emails,
                );
                if (!talentProfileId) {
                  skipped.push({
                    email: draft.talentEmail,
                    externalId: draft.externalId,
                    reason: 'Could not create a talent profile for this timesheet email.',
                  });
                  continue;
                }
                const projectId = draft.jobExternalId ? projectIds.get(draft.jobExternalId) ?? null : null;
                await upsertTargetRecruitHourRow(
                  this.prisma as never,
                  organizationId,
                  actor,
                  draft,
                  talentProfileId,
                  projectId,
                );
                hoursUpserted += 1;
              }
            } else {
              const accounts = await fetchAccounts(client, summary, deadline, cursor.afterId);
              fetched = accounts.fetched;
              timedOut = timedOut || accounts.timedOut;
              lastId = lastSalesforceId(accounts.records) || lastId;
              for (const draft of mapAccountRecords(accounts.records)) {
                if (!withinBudget()) {
                  timedOut = true;
                  lastId = draft.externalId;
                  break;
                }
                const id = await upsertTargetRecruitAccount(
                  this.prisma as never,
                  organizationId,
                  actor,
                  draft,
                );
                accountIds.set(draft.externalId, id);
                accountsFetched += 1;
                accountsUpserted += 1;
                lastId = draft.externalId;
              }
            }
          } catch (error) {
            const labels: Record<TargetRecruitSyncStep, [string, string]> = {
              jobs: ['AVTRRT__Job__c', 'Job query failed.'],
              applicants: ['AVTRRT__Job_Applicant__c', 'Job applicant query failed.'],
              allocations: ['AVTRRT__Placement__c', 'Placement query failed.'],
              hours: ['TMS__Timesheet__c', 'Timesheet query failed or no timesheet object in Salesforce.'],
              accounts: ['Account', 'Account query failed.'],
            };
            failStep(labels[step][0], error, labels[step][1]);
            cursor = nextTargetRecruitCursor(step, 0, '', undefined, stepsToRun);
            if (cursor.cycleDone) {
              break;
            }
            continue;
          }

          if (timedOut) {
            cursor = { step, afterId: lastId || cursor.afterId, cycleDone: false };
          } else {
            cursor = nextTargetRecruitCursor(step, fetched, lastId, undefined, stepsToRun);
            if (cursor.step !== step || cursor.cycleDone) {
              settings[TR_SYNC_STEP_META[step].completedKey] = new Date().toISOString();
            }
          }
          stepsThisRun += 1;
          await persistProgress(
            `Migrating ${cursor.step} (${startedDone.jobs + jobsUpserted} jobs, ${startedDone.applicants + candidatesUpserted} applicants)…`,
          );
          if (cursor.cycleDone) {
            break;
          }
          if (!withinBudget()) {
            timedOut = true;
            break;
          }
          if (stepsThisRun >= 4 && !onVercel) {
            break;
          }
        }
      }

      await this.persistMigrationIssues(organizationId, actor, 'target-recruit', cursor.step, skipped, settings);
      if (cursor.cycleDone) {
        settings.trSyncRunning = 'false';
      }
      const skipHint = formatSyncSkipHint(skipped);
      const unchangedHint =
        unchangedSteps.length > 0 ? ` Skipped unchanged today: ${unchangedSteps.join(', ')}.` : '';
      const lastSyncMessage = cursor.cycleDone
        ? `TargetRecruit cycle finished: ${startedDone.jobs + jobsUpserted} jobs, ${startedDone.applicants + candidatesUpserted} applicants, ${startedDone.allocations + allocationsUpserted} placements, ${startedDone.hours + hoursUpserted} hours, ${startedDone.accounts + accountsUpserted} accounts.${unchangedHint}${skipHint}`
        : timedOut
          ? `Partial sync (continues in background): ${jobsUpserted} jobs, ${candidatesUpserted} applicants, ${allocationsUpserted} allocations, ${hoursUpserted} hours, ${accountsUpserted} accounts this pass (${cursor.step}).${unchangedHint}${skipHint}`
          : `Synced ${accountsUpserted} account(s), ${jobsUpserted} job(s), ${candidatesUpserted} applicant(s), ${allocationsUpserted} placement(s), ${hoursUpserted} timesheet row(s).${unchangedHint}${skipHint}`;

      await persistProgress(lastSyncMessage, !halted && !cursor.cycleDone, false);
      if (timedOut && !halted && !cursor.cycleDone) {
        kickCronPath(activeTrJob.cronPath);
      }
    } catch (error) {
      const message = redactSecret(
        error instanceof Error ? error.message : 'TargetRecruit sync failed.',
        apiKey,
      );
      await this.persistMigrationIssues(
        organizationId,
        actor,
        'target-recruit',
        'sync',
        [...skipped, { externalId: 'TARGET_RECRUIT', reason: message }],
        settings,
      );
      return {
        ...empty,
        skipped,
        skipCount: numberSetting(settings, 'trSkipCount'),
        jobsFetched,
        jobsUpserted,
        candidatesFetched,
        candidatesUpserted,
        accountsFetched,
        accountsUpserted,
        allocationsFetched,
        allocationsUpserted,
        hoursFetched,
        hoursUpserted,
        currentStep: cursor.step,
        cycleDone: Boolean(cursor.cycleDone),
        running: settings.trSyncRunning === 'true' && !cursor.cycleDone,
        steps: buildTargetRecruitStepProgress({
          settings,
          currentStep: cursor.step,
          cycleDone: Boolean(cursor.cycleDone),
          skipped,
        }),
        message,
      };
    }

    const skipHint = formatSyncSkipHint(skipped);
    const unchangedHint =
      unchangedSteps.length > 0 ? ` Skipped unchanged today: ${unchangedSteps.join(', ')}.` : '';
    const message = cursor.cycleDone
      ? `TargetRecruit cycle finished: ${settings.trDoneJobs} jobs, ${settings.trDoneApplicants} applicants, ${settings.trDoneAllocations} placements, ${settings.trDoneHours} hours, ${settings.trDoneAccounts} accounts.${unchangedHint}${skipHint}`
      : timedOut
        ? `Partial TargetRecruit sync this pass (${jobsUpserted} jobs, ${candidatesUpserted} applicants, ${allocationsUpserted} allocations, ${hoursUpserted} hours, ${accountsUpserted} accounts). Continues in background.${unchangedHint}${skipHint}`
        : `TargetRecruit synced ${accountsUpserted} account(s), ${jobsUpserted} job(s), ${candidatesUpserted} applicant(s), ${allocationsUpserted} placement(s), ${hoursUpserted} timesheet row(s).${unchangedHint}${skipHint}`;

    await this.audit.record({
      organizationId,
      actorUserId: actor,
      action: 'TargetRecruitSynced',
      resourceType: 'integration',
      resourceId: row.id,
      metadata: {
        accountsUpserted,
        jobsUpserted,
        allocationsUpserted,
        hoursUpserted,
        timedOut,
      },
    });

    return {
      ok: true,
      organizationId,
      jobsFetched,
      jobsUpserted,
      candidatesFetched,
      candidatesUpserted,
      accountsFetched,
      accountsUpserted,
      allocationsFetched,
      allocationsUpserted,
      hoursFetched,
      hoursUpserted,
      skipped: skipped.slice(0, 50),
      skipCount: numberSetting(settings, 'trSkipCount'),
      timedOut,
      cycleDone: Boolean(cursor.cycleDone),
      running: settings.trSyncRunning === 'true' && !cursor.cycleDone,
      currentStep: cursor.step,
      steps: buildTargetRecruitStepProgress({
        settings,
        currentStep: cursor.step,
        cycleDone: Boolean(cursor.cycleDone),
        skipped,
      }),
      message,
    };
  }

  async inspectTargetRecruit(organizationId: string): Promise<TargetRecruitInspectResult> {
    const empty: TargetRecruitInspectResult = {
      ok: false,
      instanceUrl: '',
      oas: { ok: false, paths: [], objects: [], error: null },
      queryableSobjects: 0,
      tr1Sobjects: [],
      objects: [],
      message: '',
    };
    const row = await this.prisma.organizationIntegration.findUnique({
      where: { organizationId_provider: { organizationId, provider: INTEGRATION_PROVIDERS.TARGET_RECRUIT } },
    });
    if (!row?.enabled) {
      return { ...empty, message: 'TargetRecruit is not enabled for this organization.' };
    }
    const settings = this.asStringMap(row.settings);
    const secrets = this.readSecrets(row.encryptedSecrets);
    const apiKey = secrets.apiKey?.trim() || '';
    const apiSecret = secrets.apiSecret?.trim() || '';
    if (!apiKey || !apiSecret) {
      return { ...empty, message: 'Save a Salesforce API key and secret first.' };
    }
    let instanceUrl: string;
    try {
      instanceUrl = normalizeSalesforceInstanceUrl(settings.instanceUrl);
    } catch (error) {
      return { ...empty, message: error instanceof Error ? error.message : 'Invalid instance URL.' };
    }
    const client = new TargetRecruitClient(instanceUrl, apiKey, fetch, 8_000, apiSecret);
    const redact = (text: string) => redactSecret(redactSecret(text, apiKey), apiSecret);

    let oas: TargetRecruitInspectResult['oas'] = { ok: false, paths: [], objects: [], error: null };
    try {
      const summary = await client.fetchOasSummary();
      oas = { ok: true, paths: summary.paths, objects: summary.objects, error: null };
    } catch (error) {
      oas = {
        ok: false,
        paths: [],
        objects: [],
        error: redact(error instanceof Error ? error.message : 'OAS request failed.'),
      };
    }

    let queryable: string[] = [];
    try {
      queryable = await client.listQueryableSobjects();
    } catch (error) {
      return {
        ...empty,
        instanceUrl,
        oas,
        message: redact(error instanceof Error ? error.message : 'Could not list sObjects.'),
      };
    }
    const tr1Sobjects = queryable.filter(
      (name) => !isNoiseSobject(name) && /^(TR1|AVTRRT|TMS)__/i.test(name),
    );
    const candidates = [
      'Account',
      'Contact',
      ...Object.keys(TARGET_RECRUIT_OBJECTS),
      ...JOB_SOBJECT_CANDIDATES,
      ...CLOSING_REPORT_SOBJECT_CANDIDATES,
      ...TIMESHEET_SOBJECT_CANDIDATES,
      ...tr1Sobjects.slice(0, 20),
    ];
    const seen = new Set<string>();
    const objects: TargetRecruitInspectResult['objects'] = [];
    for (const sobject of candidates) {
      if (seen.has(sobject)) {
        continue;
      }
      seen.add(sobject);
      objects.push(await this.inspectSalesforceObject(client, sobject, redact));
    }
    const reachable = objects.filter((item) => item.ok && (item.recordCount ?? 0) > 0).length;
    return {
      ok: objects.some((item) => item.ok),
      instanceUrl,
      oas,
      queryableSobjects: queryable.length,
      tr1Sobjects,
      objects,
      message: `Queryable sObjects: ${queryable.length}. Inspected ${objects.length} (${reachable} with rows). OAS ${oas.ok ? 'ok' : 'failed'}.`,
    };
  }

  private async persistMigrationIssues(
    organizationId: string,
    actorUserId: string | null,
    provider: 'humand' | 'target-recruit',
    step: string,
    skipped: MigrationSkipItem[],
    settings: Record<string, string>,
  ) {
    if (skipped.length === 0) {
      return;
    }
    const countKey = provider === 'humand' ? 'humandSkipCount' : 'trSkipCount';
    settings[countKey] = String(numberSetting(settings, countKey) + skipped.length);
    await this.errorLogs.recordMany(
      skipped.map((item) => ({
        organizationId,
        actorUserId,
        section: `migration.${provider}.${step}`,
        message: item.reason,
        payload: item,
      })),
    );
  }

  async downloadSkipReport(
    organizationId: string,
    provider: string,
  ): Promise<MigrationSkipDownload> {
    const key =
      provider === INTEGRATION_PROVIDERS.HUMAND
        ? 'HUMAND'
        : provider === INTEGRATION_PROVIDERS.TARGET_RECRUIT
          ? 'TARGET_RECRUIT'
          : null;
    if (!key) {
      throw validationError('Only Humand and TargetRecruit have skip reports.');
    }
    const row = await this.prisma.organizationIntegration.findUnique({
      where: { organizationId_provider: { organizationId, provider: key } },
    });
    const settings = this.asStringMap(row?.settings);
    const prefix = key === 'HUMAND' ? 'migration.humand' : 'migration.target-recruit';
    const sinceRaw = key === 'HUMAND' ? settings.humandSkipCycleAt : settings.trSkipCycleAt;
    const since = sinceRaw ? new Date(sinceRaw) : null;
    const rows = await this.errorLogs.listBySectionPrefix(
      organizationId,
      prefix,
      since && Number.isFinite(since.getTime()) ? since : null,
    );
    const stamp = new Date().toISOString().slice(0, 10);
    const slug = key === 'HUMAND' ? 'humand' : 'target-recruit';
    return {
      filename: `${slug}-not-migrated-${stamp}.csv`,
      csv: migrationSkipCsv(key, rows),
      count: rows.length,
    };
  }

  private async inspectSalesforceObject(
    client: TargetRecruitClient,
    sobject: string,
    redact: (text: string) => string,
  ): Promise<TargetRecruitInspectResult['objects'][number]> {
    const blank = {
      sobject,
      ok: false,
      queryable: null as boolean | null,
      label: null as string | null,
      fieldCount: 0,
      sampleFields: [] as string[],
      recordCount: null as number | null,
      samples: [] as Array<Record<string, unknown>>,
      error: null as string | null,
    };
    try {
      const described = await client.describeSobject(sobject);
      const fieldSet = new Set(described.fields);
      const prefer = [
        'Id',
        'Name',
        'Email',
        'LastModifiedDate',
        'AVTRRT__Status__c',
        'AVTRRT__Job_Status__c',
        'AVTRRT__Job__c',
        'AVTRRT__Account__c',
        'AVTRRT__Candidate__c',
        'AVTRRT__Contact__c',
        'AVTRRT__Applicant__c',
        'AVTRRT__Email__c',
        'AVTRRT__Candidate_Email__c',
        'TMS__Total_Hours__c',
        'TMS__Week_Start_Date__c',
        'TR1__Status__c',
        'TR1__Job__c',
        'TR1__Account__c',
      ];
      const personFields = described.fields.filter((name) =>
        /email|candidate|contact|applicant|employee/i.test(name),
      );
      const sampleFields = [
        ...prefer.filter((name) => fieldSet.has(name)),
        ...personFields,
        ...described.lookups
          .filter((lookup) => /contact|candidate|applicant|employee|person/i.test(`${lookup.name} ${lookup.relationshipName}`))
          .map((lookup) => `${lookup.relationshipName}.Email`),
      ].filter((name, index, all) => all.indexOf(name) === index).slice(0, 10);
      if (sampleFields.length === 0) {
        sampleFields.push(...described.fields.slice(0, 4));
      }
      if (!described.queryable) {
        return { ...blank, ok: true, queryable: false, label: described.label, fieldCount: described.fields.length, sampleFields };
      }
      const counted = await client.query(`SELECT COUNT() FROM ${sobject}`);
      const select = sampleFields.length > 0 ? sampleFields.join(', ') : 'Id';
      let page;
      try {
        page = await client.query(`SELECT ${select} FROM ${sobject} ORDER BY LastModifiedDate DESC LIMIT 3`);
      } catch {
        page = await client.query(`SELECT ${select} FROM ${sobject} LIMIT 3`);
      }
      return {
        sobject,
        ok: true,
        queryable: true,
        label: described.label,
        fieldCount: described.fields.length,
        sampleFields,
        recordCount: counted.totalSize,
        samples: page.records.slice(0, 3).map((row) => {
          if (!row || typeof row !== 'object') {
            return {};
          }
          const copy = { ...(row as Record<string, unknown>) };
          delete copy.attributes;
          return copy;
        }),
        error: null,
      };
    } catch (error) {
      return {
        ...blank,
        error: redact(error instanceof Error ? error.message : 'Describe/query failed.'),
      };
    }
  }

  private async upsertHumandTalent(
    organizationId: string,
    actorUserId: string | null,
    draft: HumandTalentDraft,
    calendars: Array<{ id: string; name: string; countries: string[] }>,
    settings?: Record<string, string>,
  ) {
    const holidayCalendarId = matchHolidayCalendarId(draft.holidayCalendarHint, draft.country, calendars);
    const hireDate = draft.hireDate ? new Date(`${draft.hireDate}T00:00:00.000Z`) : null;
    const existing = await this.prisma.talentProfile.findFirst({
      where: {
        organizationId,
        OR: [
          { email: draft.email },
          { personalEmail: draft.email },
          ...(draft.personalEmail
            ? [{ email: draft.personalEmail }, { personalEmail: draft.personalEmail }]
            : []),
        ],
      },
      select: { id: true, userId: true },
    });
    const userId = existing?.userId
      ? existing.userId
      : await this.ensureHumandLoginUser(organizationId, actorUserId, draft);
    const directory = {
      firstName: draft.firstName,
      lastName: draft.lastName,
      country: draft.country,
      location: draft.location,
      timezone: draft.timezone,
      department: draft.department,
      ...(draft.jobTitle ? { jobTitle: draft.jobTitle } : {}),
      ...(draft.seniority ? { seniority: draft.seniority } : {}),
      employmentType: draft.employmentType,
      status: draft.status,
      ...(hireDate ? { hireDate } : {}),
      ...(holidayCalendarId ? { holidayCalendarId } : {}),
      ...(draft.salaryAmount !== null
        ? { salaryAmount: draft.salaryAmount, salaryPeriod: draft.salaryPeriod }
        : {}),
      ...(draft.currency ? { currency: draft.currency.slice(0, 6).toUpperCase() } : {}),
      personalEmail: draft.personalEmail,
      ...(draft.status === 'ACTIVE' ? { deletedAt: null } : {}),
      ...(userId && !existing?.userId ? { userId } : {}),
      updatedBy: actorUserId,
    };
    if (existing) {
      await this.prisma.talentProfile.update({
        where: { id: existing.id },
        data: directory,
      });
    } else {
      await this.prisma.talentProfile.create({
        data: {
          id: newId(),
          organizationId,
          email: draft.email,
          createdBy: actorUserId,
          ...(userId ? { userId } : {}),
          ...directory,
        },
      });
    }
    if (settings) {
      this.rememberHumandReportsTo(settings, draft);
    }
  }

  private rememberHumandReportsTo(settings: Record<string, string>, draft: HumandTalentDraft) {
    const idToEmail = parseStringMap(settings.humandIdToEmail);
    idToEmail[draft.email] = draft.email;
    if (draft.employeeInternalId) {
      idToEmail[draft.employeeInternalId] = draft.email;
    }
    if (draft.humandUserId != null) {
      idToEmail[String(draft.humandUserId)] = draft.email;
    }
    settings.humandIdToEmail = JSON.stringify(idToEmail);
    if (!draft.managerInternalId) {
      return;
    }
    const reportsTo = parseStringMap(settings.humandReportsTo);
    reportsTo[draft.email] = draft.managerInternalId;
    settings.humandReportsTo = JSON.stringify(reportsTo);
  }

  private async resolveHumandManagers(
    organizationId: string,
    _actorUserId: string | null,
    settings: Record<string, string>,
    withinBudget?: () => boolean,
  ) {
    const reportsTo = parseStringMap(settings.humandReportsTo);
    for (const [email, bossId] of Object.entries(reportsTo)) {
      if (withinBudget && !withinBudget()) {
        return;
      }
      await this.linkHumandManager(organizationId, email, bossId, settings);
    }
  }

  private async linkHumandManager(
    organizationId: string,
    employeeEmail: string,
    managerInternalId: string | null,
    settings: Record<string, string>,
  ) {
    if (!managerInternalId) {
      return;
    }
    const employee = employeeEmail.toLowerCase();
    const bossKey = managerInternalId.toLowerCase();
    if (employee === bossKey) {
      return;
    }
    const idToEmail = parseStringMap(settings.humandIdToEmail);
    const bossEmail = idToEmail[bossKey] ?? (bossKey.includes('@') ? bossKey : null);
    if (!bossEmail || bossEmail === employee) {
      return;
    }
    const managerUser = await this.prisma.user.findUnique({
      where: { email: bossEmail },
      select: { id: true },
    });
    const managerUserId =
      managerUser?.id ??
      (
        await this.prisma.talentProfile.findFirst({
          where: { organizationId, email: bossEmail, deletedAt: null, userId: { not: null } },
          select: { userId: true },
        })
      )?.userId ??
      null;
    if (!managerUserId) {
      return;
    }
    await this.prisma.talentProfile.updateMany({
      where: { organizationId, email: employee, deletedAt: null },
      data: { managerUserId },
    });
  }

  private async ensureTalentFromSalesforcePlacement(
    organizationId: string,
    actorUserId: string | null,
    draft: {
      talentEmail: string | null;
      talentFirstName: string | null;
      talentLastName: string | null;
      externalId: string;
    },
    emails: Map<string, string>,
  ): Promise<string | null> {
    const email = draft.talentEmail?.toLowerCase();
    if (!email?.includes('@')) {
      return null;
    }
    const fromIndex = emails.get(email);
    if (fromIndex) {
      return fromIndex;
    }
    const firstName = draft.talentFirstName?.trim() || email.split('@')[0] || 'Talent';
    const lastName = draft.talentLastName?.trim() || 'Unknown';
    const existing = await this.prisma.talentProfile.findFirst({
      where: { organizationId, OR: [{ email }, { personalEmail: email }] },
      select: { id: true, deletedAt: true, userId: true },
    });
    if (existing) {
      if (existing.deletedAt) {
        await this.prisma.talentProfile.update({
          where: { id: existing.id },
          data: {
            firstName,
            lastName,
            status: 'ACTIVE',
            deletedAt: null,
            updatedBy: actorUserId,
          },
        });
      }
      emails.set(email, existing.id);
      return existing.id;
    }
    let created: { id: string };
    try {
      created = await this.prisma.talentProfile.create({
        data: {
          id: newId(),
          organizationId,
          firstName,
          lastName,
          email,
          status: 'ACTIVE',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        },
        select: { id: true },
      });
    } catch (error) {
      const raced = await this.prisma.talentProfile.findFirst({
        where: { organizationId, OR: [{ email }, { personalEmail: email }] },
        select: { id: true },
      });
      if (!raced) {
        throw error;
      }
      emails.set(email, raced.id);
      return raced.id;
    }
    emails.set(email, created.id);
    return created.id;
  }

  private async ensureTalentLoginUsers(
    organizationId: string,
    actorUserId: string | null,
    people: Array<{
      email: string;
      firstName: string;
      lastName: string;
      userId: string | null;
      status?: string;
    }>,
  ) {
    for (const person of people) {
      if (person.userId) {
        continue;
      }
      const userId = await this.ensureHumandLoginUser(organizationId, actorUserId, {
        email: person.email.toLowerCase(),
        firstName: person.firstName,
        lastName: person.lastName,
        isManager: false,
        status: person.status === 'TERMINATED' ? 'TERMINATED' : 'ACTIVE',
      } as HumandTalentDraft);
      if (userId && !person.userId) {
        await this.prisma.talentProfile.updateMany({
          where: { organizationId, email: person.email, userId: null },
          data: { userId },
        });
      }
    }
  }

  /** SSO-ready User + org membership. Adds employee (and manager) without stripping other roles. */
  private async ensureHumandLoginUser(
    organizationId: string,
    actorUserId: string | null,
    draft: HumandTalentDraft,
  ): Promise<string | null> {
    const name = `${draft.firstName} ${draft.lastName}`.trim() || draft.email;
    let user = await this.prisma.user.findUnique({
      where: { email: draft.email },
      select: { id: true, status: true, name: true },
    });
    if (!user) {
      user = await this.prisma.user.create({
        data: {
          id: newId(),
          email: draft.email,
          name,
          status: 'ACTIVE',
        },
        select: { id: true, status: true, name: true },
      });
    } else if (
      user.status !== 'SUSPENDED' &&
      user.status !== 'DEACTIVATED' &&
      user.name !== name
    ) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { name },
      });
    }
    if (user.status === 'SUSPENDED' || user.status === 'DEACTIVATED') {
      return user.id;
    }

    let membership = await this.prisma.membership.findUnique({
      where: { organizationId_userId: { organizationId, userId: user.id } },
      include: { roles: { include: { role: { select: { key: true } } } } },
    });
    const membershipStatus = membershipStatusFromHumand(draft.status);
    if (!membership) {
      membership = await this.prisma.membership.create({
        data: {
          id: newId(),
          organizationId,
          userId: user.id,
          status: membershipStatus,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        },
        include: { roles: { include: { role: { select: { key: true } } } } },
      });
    } else if (membership.status !== membershipStatus) {
      await this.prisma.membership.update({
        where: { id: membership.id },
        data: { status: membershipStatus, updatedBy: actorUserId },
      });
      if (membershipStatus === 'DISABLED') {
        await this.prisma.session.updateMany({
          where: { userId: user.id, organizationId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    }

    const currentKeys = membership.roles.map((row) => row.role.key);
    const nextKeys = mergeHumandMembershipRoles(currentKeys, draft.isManager);
    const missing = nextKeys.filter((key) => !currentKeys.includes(key));
    if (missing.length === 0) {
      return user.id;
    }
    const roles = await this.prisma.role.findMany({
      where: { organizationId, key: { in: missing } },
      select: { id: true },
    });
    if (roles.length > 0) {
      await this.prisma.membershipRole.createMany({
        data: roles.map((role) => ({ membershipId: membership.id, roleId: role.id })),
        skipDuplicates: true,
      });
    }
    return user.id;
  }

  private continueHumandInBackground(
    organizationId: string,
    actorUserId: string | null,
    job?: HumandJobName,
  ) {
    void waitUntilOrVoid(() =>
      this.syncHumand(organizationId, actorUserId, { scheduled: true, job }),
    );
  }

  private continueTargetRecruitInBackground(
    organizationId: string,
    actorUserId: string | null,
    step?: TrJobName,
  ) {
    void waitUntilOrVoid(() =>
      this.runTargetRecruitSync(organizationId, actorUserId, {
        steps: step ? [step] : undefined,
        job: step,
      }),
    );
  }

  async sendDistibotReminder(organizationId: string, text: string): Promise<boolean> {
    const row = await this.prisma.organizationIntegration.findUnique({
      where: { organizationId_provider: { organizationId, provider: 'DISTIBOT' } },
    });
    if (!row?.enabled) {
      return false;
    }
    const settings = this.asStringMap(row.settings);
    const webhookUrl = settings.webhookUrl?.trim();
    if (!webhookUrl) {
      return false;
    }
    const secrets = this.readSecrets(row.encryptedSecrets);
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(secrets.apiKey ? { Authorization: `Bearer ${secrets.apiKey}` } : {}),
      },
      body: JSON.stringify({ text }),
    });
    return response.ok;
  }

  private async testProvider(organizationId: string, provider: IntegrationProviderKey): Promise<string> {
    if (provider === INTEGRATION_PROVIDERS.GOOGLE_SSO) {
      return this.testGoogleSso(organizationId);
    }
    if (provider === INTEGRATION_PROVIDERS.HUMAND) {
      return this.testHumand(organizationId);
    }
    if (provider === INTEGRATION_PROVIDERS.DISTIBOT) {
      return this.testDistibot(organizationId);
    }
    return this.testTargetRecruit(organizationId);
  }

  private async testTargetRecruit(organizationId: string): Promise<string> {
    const row = await this.requireRow(organizationId, INTEGRATION_PROVIDERS.TARGET_RECRUIT);
    const settings = this.asStringMap(row.settings);
    const secrets = this.readSecrets(row.encryptedSecrets);
    const apiKey = secrets.apiKey?.trim() || '';
    const apiSecret = secrets.apiSecret?.trim() || '';
    if (!apiKey) {
      throw new Error('Save a Salesforce API key first.');
    }
    if (!apiSecret) {
      throw new Error('Save a Salesforce API secret first.');
    }
    const instanceUrl = normalizeSalesforceInstanceUrl(settings.instanceUrl);
    const client = new TargetRecruitClient(instanceUrl, apiKey, fetch, 6_000, apiSecret);
    try {
      const summary = await client.fetchOasSummary();
      await this.prisma.organizationIntegration.update({
        where: { id: row.id },
        data: {
          settings: {
            ...settings,
            instanceUrl,
            oasSummary: JSON.stringify(summary),
            oasFetchedAt: summary.fetchedAt,
          },
        },
      });
      return `Salesforce OAS ok at ${instanceUrl} (${summary.paths.length} path(s), ${summary.objects.length} object(s)).`;
    } catch (oasError) {
      const oasMessage = oasError instanceof Error ? oasError.message : 'OAS unavailable.';
      if (/rejected the API key/i.test(oasMessage)) {
        throw oasError;
      }
      await client.queryOrganization();
      return `Salesforce REST query ok at ${instanceUrl} (OAS not enabled).`;
    }
  }

  private async testGoogleSso(organizationId: string): Promise<string> {
    const row = await this.requireRow(organizationId, INTEGRATION_PROVIDERS.GOOGLE_SSO);
    const settings = this.asStringMap(row.settings);
    const secrets = this.readSecrets(row.encryptedSecrets);
    const clientId = settings.clientId?.trim() || secrets.clientId?.trim() || '';
    const clientSecret = secrets.clientSecret?.trim() || '';
    if (!clientId || !clientSecret) {
      throw new Error('Save a Google Client ID and Client secret first.');
    }
    const redirectUri = `${loadEnv().WEB_ORIGIN.replace(/\/$/, '')}/api/v1/auth/oauth/google/callback`;
    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'authorization_code',
      code: 'qrew-connection-test',
      redirect_uri: redirectUri,
    });
    const response = await this.fetchJson('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    const errorCode = typeof response.json.error === 'string' ? response.json.error : '';
    if (response.status === 401 || errorCode === 'invalid_client') {
      throw new Error('Google rejected the client ID or secret.');
    }
    if (errorCode === 'redirect_uri_mismatch') {
      throw new Error(
        `Google redirect_uri mismatch. Add this exact URI in Google Cloud: ${redirectUri}`,
      );
    }
    if (errorCode === 'invalid_grant' || errorCode === 'invalid_request' || response.status < 500) {
      return `Google accepted the OAuth client. Use redirect URI ${redirectUri}`;
    }
    throw new Error('Google token endpoint did not accept this client.');
  }

  private async testHumand(organizationId: string): Promise<string> {
    const row = await this.requireRow(organizationId, INTEGRATION_PROVIDERS.HUMAND);
    const settings = this.asStringMap(row.settings);
    const secrets = this.readSecrets(row.encryptedSecrets);
    const apiKey = secrets.apiKey?.trim() || '';
    if (!apiKey) {
      throw new Error('Save a Humand API key first.');
    }
    const base = normalizeHumandBaseUrl(settings.baseUrl);
    const client = new HumandClient(base, apiKey);
    const sample = await client.getUsers(1, 1);
    return `Humand users API ok at ${base} (${sample.count} user(s)).`;
  }

  private async testDistibot(organizationId: string): Promise<string> {
    const row = await this.requireRow(organizationId, INTEGRATION_PROVIDERS.DISTIBOT);
    const settings = this.asStringMap(row.settings);
    const webhookUrl = settings.webhookUrl?.trim();
    if (!webhookUrl) {
      throw new Error('Save a DistiBot webhook URL first.');
    }
    const secrets = this.readSecrets(row.encryptedSecrets);
    const response = await this.fetchJson(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(secrets.apiKey ? { Authorization: `Bearer ${secrets.apiKey}` } : {}),
      },
      body: JSON.stringify({ text: 'Qrew connection test: DistiBot webhook is configured.' }),
    });
    if (response.status >= 200 && response.status < 300) {
      return `DistiBot webhook accepted the test message (HTTP ${response.status}).`;
    }
    throw new Error(`DistiBot webhook returned HTTP ${response.status}.`);
  }

  private async requireRow(organizationId: string, provider: IntegrationProviderKey) {
    const row = await this.prisma.organizationIntegration.findUnique({
      where: { organizationId_provider: { organizationId, provider } },
    });
    if (!row) {
      throw new Error('Save this integration before testing.');
    }
    return row;
  }

  private async fetchJson(
    url: string,
    init: RequestInit,
  ): Promise<{ status: number; json: Record<string, unknown> }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const response = await fetch(url, { ...init, signal: controller.signal });
      let json: Record<string, unknown> = {};
      try {
        const parsed = (await response.json()) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          json = parsed as Record<string, unknown>;
        }
      } catch {
        json = {};
      }
      return { status: response.status, json };
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('Connection timed out after 8 seconds.');
      }
      throw new Error(error instanceof Error ? error.message : 'Network error.');
    } finally {
      clearTimeout(timer);
    }
  }

  private toRecord(
    provider: IntegrationProviderKey,
    row: {
      enabled: boolean;
      settings: unknown;
      encryptedSecrets: string;
      updatedAt: Date;
    } | null,
  ): IntegrationRecord {
    const secrets = row ? this.readSecrets(row.encryptedSecrets) : {};
    const configuredSecrets: Record<string, boolean> = {};
    for (const key of Object.keys(secrets)) {
      configuredSecrets[key] = Boolean(secrets[key]);
    }
    return {
      provider,
      enabled: row?.enabled ?? false,
      settings: row ? this.asStringMap(row.settings) : {},
      configuredSecrets,
      updatedAt: row?.updatedAt.toISOString() ?? null,
    };
  }

  private mergeSettings(existing: unknown, incoming?: Record<string, string>): Record<string, string> {
    const current = this.asStringMap(existing);
    if (!incoming) {
      return current;
    }
    const next = { ...current };
    for (const [key, value] of Object.entries(incoming)) {
      next[key] = value.trim();
    }
    return next;
  }

  private mergeSecrets(sealed: string, incoming?: Record<string, string>): string {
    const current = this.readSecrets(sealed);
    if (!incoming) {
      return sealed;
    }
    const next = { ...current };
    for (const [key, value] of Object.entries(incoming)) {
      const trimmed = value.trim();
      if (trimmed) {
        next[key] = trimmed;
      }
    }
    if (Object.keys(next).length === 0) {
      return '';
    }
    return this.secrets.seal(JSON.stringify(next));
  }

  private readSecrets(sealed: string): Record<string, string> {
    if (!sealed.trim()) {
      return {};
    }
    try {
      const parsed = JSON.parse(this.secrets.open(sealed)) as unknown;
      return this.asStringMap(parsed);
    } catch {
      return {};
    }
  }

  private jobEnabled(settings: Record<string, string>, key: string): boolean {
    const value = (settings[key] ?? 'true').trim().toLowerCase();
    return value !== 'false' && value !== '0' && value !== 'off';
  }

  private asStringMap(value: unknown): Record<string, string> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return {};
    }
    const result: Record<string, string> = {};
    for (const [key, item] of Object.entries(value)) {
      if (typeof item === 'string') {
        result[key] = item;
      }
    }
    return result;
  }
}
