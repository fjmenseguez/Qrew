import { describe, expect, it } from 'vitest';
import {
  buildTargetRecruitStepProgress,
  addDoneCount,
  isSameArtDay,
  nextTargetRecruitCursor,
  parseTargetRecruitSteps,
  soqlPagedFrom,
  upsertTargetRecruitCandidate,
  upsertTargetRecruitJob,
  weekBoundsUtc,
  type TargetRecruitDb,
} from './target-recruit-sync.js';
import type { TargetRecruitCandidateDraft, TargetRecruitJobDraft } from './target-recruit-map.js';

type JobRow = { id: string; organizationId: string; externalId: string; title: string; deletedAt: Date | null };
type CandidateRow = {
  id: string;
  organizationId: string;
  externalId: string | null;
  email: string;
  firstName: string;
  deletedAt: Date | null;
};
type TalentRow = {
  id: string;
  organizationId: string;
  email: string;
  personalEmail?: string | null;
  deletedAt: Date | null;
};

function memoryDb(seed?: { jobs?: JobRow[]; candidates?: CandidateRow[]; talent?: TalentRow[] }): TargetRecruitDb & {
  jobs: JobRow[];
  candidates: CandidateRow[];
} {
  const jobs = seed?.jobs ?? [];
  const candidates = seed?.candidates ?? [];
  const talent = seed?.talent ?? [];
  return {
    jobs,
    candidates,
    job: {
      findFirst: async ({ where }) =>
        jobs.find(
          (row) =>
            row.organizationId === where.organizationId &&
            row.externalId === where.externalId &&
            (where.deletedAt === undefined || row.deletedAt === where.deletedAt),
        ) ?? null,
      create: async ({ data }) => {
        const row = data as JobRow;
        if (jobs.some((item) => item.organizationId === row.organizationId && item.externalId === row.externalId)) {
          const error = new Error('Unique constraint failed on organizationId_externalId');
          (error as { code: string }).code = 'P2002';
          throw error;
        }
        jobs.push(row);
        return { id: row.id };
      },
      update: async ({ where, data }) => {
        const row = jobs.find((item) => item.id === where.id);
        if (row) {
          Object.assign(row, data);
        }
        return row;
      },
    },
    candidate: {
      findFirst: async ({ where }) => {
        const org = where.organizationId as string;
        return (
          candidates.find((row) => {
            if (row.organizationId !== org) {
              return false;
            }
            if (where.deletedAt !== undefined && row.deletedAt !== where.deletedAt) {
              return false;
            }
            if (where.externalId) {
              return row.externalId === where.externalId;
            }
            if (where.email) {
              return row.email === where.email;
            }
            return false;
          }) ?? null
        );
      },
      create: async ({ data }) => {
        const row = data as CandidateRow;
        candidates.push({ ...row, deletedAt: null });
        return { id: row.id };
      },
      update: async ({ where, data }) => {
        const row = candidates.find((item) => item.id === where.id);
        if (row) {
          Object.assign(row, data);
        }
        return row;
      },
    },
    talentProfile: {
      findFirst: async ({ where }) =>
        talent.find((row) => {
          if (row.organizationId !== where.organizationId) {
            return false;
          }
          if (where.deletedAt !== undefined && row.deletedAt !== where.deletedAt) {
            return false;
          }
          const clauses = [
            ...(Array.isArray(where.OR) ? where.OR : []),
            ...(where.email || where.personalEmail ? [where] : []),
          ] as Array<{ email?: string; personalEmail?: string }>;
          return clauses.some(
            (clause) =>
              (clause.email && row.email === clause.email) ||
              (clause.personalEmail && row.personalEmail === clause.personalEmail),
          );
        }) ?? null,
    },
  };
}

const job: TargetRecruitJobDraft = {
  externalId: 'a0Jjob1',
  title: 'Backend Engineer',
  description: null,
  status: 'OPEN',
  employmentType: 'FULL_TIME',
  openings: 1,
  location: 'Remote',
  compensationMin: null,
  compensationMax: null,
  accountExternalId: null,
};

const candidate: TargetRecruitCandidateDraft = {
  externalId: '003cand1',
  firstName: 'Maya',
  lastName: 'Chen',
  email: 'maya@example.test',
  phone: null,
  location: null,
  currentTitle: 'Engineer',
  linkedinUrl: null,
  source: 'TARGET_RECRUIT',
};

describe('upsertTargetRecruitJob', () => {
  it('creates then updates the same Salesforce Id (idempotent)', async () => {
    const db = memoryDb();
    await upsertTargetRecruitJob(db, 'org-a', 'actor', job);
    await upsertTargetRecruitJob(db, 'org-a', 'actor', { ...job, title: 'Staff Engineer' });
    expect(db.jobs).toHaveLength(1);
    expect(db.jobs[0]?.title).toBe('Staff Engineer');
    expect(db.jobs[0]?.externalId).toBe('a0Jjob1');
  });

  it('does not update another tenant job that shares the Salesforce Id', async () => {
    const db = memoryDb({
      jobs: [
        {
          id: 'job-b',
          organizationId: 'org-b',
          externalId: 'a0Jjob1',
          title: 'Northstar Job',
          deletedAt: null,
        },
      ],
    });
    await upsertTargetRecruitJob(db, 'org-a', 'actor', job);
    expect(db.jobs).toHaveLength(2);
    expect(db.jobs.find((row) => row.organizationId === 'org-b')?.title).toBe('Northstar Job');
    expect(db.jobs.find((row) => row.organizationId === 'org-a')?.title).toBe('Backend Engineer');
  });

  it('reuses a soft-deleted job with the same Salesforce Id instead of inserting a duplicate', async () => {
    const db = memoryDb({
      jobs: [
        {
          id: 'job-old',
          organizationId: 'org-a',
          externalId: 'a0Jjob1',
          title: 'Archived',
          deletedAt: new Date('2026-01-01T00:00:00.000Z'),
        },
      ],
    });
    await upsertTargetRecruitJob(db, 'org-a', 'actor', job);
    expect(db.jobs).toHaveLength(1);
    expect(db.jobs[0]?.id).toBe('job-old');
    expect(db.jobs[0]?.title).toBe('Backend Engineer');
    expect(db.jobs[0]?.deletedAt).toBeNull();
  });
});

describe('upsertTargetRecruitCandidate', () => {
  it('upserts by Salesforce Id and skips Humand/talent employees', async () => {
    const db = memoryDb({
      talent: [{ id: 'tp1', organizationId: 'org-a', email: 'maya@example.test', deletedAt: null }],
    });
    expect(await upsertTargetRecruitCandidate(db, 'org-a', 'actor', candidate)).toBe('skipped-employee');
    expect(db.candidates).toHaveLength(0);

    const byPersonal = memoryDb({
      talent: [
        {
          id: 'tp2',
          organizationId: 'org-a',
          email: 'maya@distillery.com',
          personalEmail: 'maya@example.test',
          deletedAt: null,
        },
      ],
    });
    expect(await upsertTargetRecruitCandidate(byPersonal, 'org-a', 'actor', candidate)).toBe(
      'skipped-employee',
    );

    const empty = memoryDb();
    await upsertTargetRecruitCandidate(empty, 'org-a', 'actor', candidate);
    await upsertTargetRecruitCandidate(empty, 'org-a', 'actor', { ...candidate, firstName: 'Maya Ann' });
    expect(empty.candidates).toHaveLength(1);
    expect(empty.candidates[0]?.firstName).toBe('Maya Ann');
  });

  it('cannot attach org B talent/candidates when syncing org A', async () => {
    const db = memoryDb({
      candidates: [
        {
          id: 'cand-b',
          organizationId: 'org-b',
          externalId: '003cand1',
          email: 'maya@example.test',
          firstName: 'Kept',
          deletedAt: null,
        },
      ],
      talent: [{ id: 'tp-b', organizationId: 'org-b', email: 'maya@example.test', deletedAt: null }],
    });
    expect(await upsertTargetRecruitCandidate(db, 'org-a', 'actor', candidate)).toBe('created');
    expect(db.candidates.find((row) => row.id === 'cand-b')?.firstName).toBe('Kept');
    expect(db.candidates.filter((row) => row.organizationId === 'org-a')).toHaveLength(1);
  });
});

describe('soqlPagedFrom', () => {
  it('pages Salesforce objects by Id with a 200-row LIMIT', () => {
    expect(soqlPagedFrom('TR1__Job__c')).toBe('FROM TR1__Job__c ORDER BY Id ASC LIMIT 400');
    expect(soqlPagedFrom('Account', '001xx000003DGbqAAG')).toBe(
      "FROM Account WHERE Id > '001xx000003DGbqAAG' ORDER BY Id ASC LIMIT 400",
    );
  });
});

describe('buildTargetRecruitStepProgress', () => {
  it('shows totals vs migrated and marks a job running only from its running flag', () => {
    const steps = buildTargetRecruitStepProgress({
      settings: {
        trRunningJobs: 'true',
        trTotalJobs: '120',
        trDoneJobs: '50',
        trSobjectJobs: 'AVTRRT__Job__c',
        trTotalAllocations: '300',
        trDoneAllocations: '0',
        trTotalHours: '10',
        trDoneHours: '0',
        trTotalAccounts: '80',
        trDoneAccounts: '0',
      },
      currentStep: 'jobs',
      cycleDone: false,
      skipped: [],
    });
    expect(steps[0]?.status).toBe('pending');
    expect(steps[1]).toMatchObject({
      key: 'jobs',
      sobject: 'AVTRRT__Job__c',
      total: 120,
      upserted: 50,
      status: 'running',
    });
    expect(steps[2]?.status).toBe('pending');
  });

  it('does not keep a stopped job as running just because the cursor is parked on it', () => {
    const steps = buildTargetRecruitStepProgress({
      settings: {
        trRunningAccounts: 'false',
        trCancelAccounts: 'true',
        trCursorStep: 'accounts',
        trTotalAccounts: '7400',
        trDoneAccounts: '400',
      },
      currentStep: 'accounts',
      cycleDone: false,
      skipped: [],
    });
    expect(steps.find((step) => step.key === 'accounts')?.status).toBe('pending');
  });

  it('does not mark skipped objects as done when a subset is running', () => {
    const steps = buildTargetRecruitStepProgress({
      settings: { trSyncSteps: 'hours', trTotalHours: '10', trDoneHours: '2', trRunningHours: 'true' },
      currentStep: 'hours',
      cycleDone: false,
      skipped: [],
    });
    expect(steps.find((step) => step.key === 'accounts')?.status).toBe('pending');
    expect(steps.find((step) => step.key === 'hours')).toMatchObject({
      included: true,
      status: 'running',
      upserted: 2,
    });
  });
});

describe('addDoneCount', () => {
  it('does not report more migrated rows than Salesforce COUNT()', () => {
    const settings = { trDoneAccounts: '7400', trTotalAccounts: '7423' };
    addDoneCount(settings, { doneKey: 'trDoneAccounts', totalKey: 'trTotalAccounts' }, 50);
    expect(settings.trDoneAccounts).toBe('7423');
  });
});

describe('isSameArtDay', () => {
  it('treats timestamps on the same Argentina calendar day as unchanged', () => {
    expect(isSameArtDay('2026-12-21T03:00:00.000Z', new Date('2026-12-21T18:00:00.000Z'))).toBe(true);
    expect(isSameArtDay('2026-12-20T23:00:00.000Z', new Date('2026-12-21T18:00:00.000Z'))).toBe(false);
  });
});

describe('parseTargetRecruitSteps', () => {
  it('keeps Salesforce object order and falls back to the full cycle', () => {
    expect(parseTargetRecruitSteps(['hours', 'applicants', 'allocations'])).toEqual([
      'applicants',
      'allocations',
      'hours',
    ]);
    expect(parseTargetRecruitSteps('')).toEqual(['accounts', 'jobs', 'applicants', 'allocations', 'hours']);
  });
});

describe('nextTargetRecruitCursor', () => {
  it('stays on the same step while a full page remains', () => {
    expect(nextTargetRecruitCursor('jobs', 400, 'a0Bxx0000000001')).toEqual({
      step: 'jobs',
      afterId: 'a0Bxx0000000001',
      cycleDone: false,
    });
  });

  it('advances accounts → jobs → applicants → allocations → hours then wraps', () => {
    expect(nextTargetRecruitCursor('accounts', 3, 'x')).toMatchObject({ step: 'jobs', afterId: '' });
    expect(nextTargetRecruitCursor('jobs', 3, 'x')).toMatchObject({ step: 'applicants', afterId: '' });
    expect(nextTargetRecruitCursor('applicants', 3, 'x')).toMatchObject({ step: 'allocations', afterId: '' });
    expect(nextTargetRecruitCursor('hours', 2, 'x')).toEqual({
      step: 'accounts',
      afterId: '',
      cycleDone: true,
    });
  });

  it('runs only the selected Salesforce objects', () => {
    expect(nextTargetRecruitCursor('applicants', 3, 'x', 400, ['applicants', 'hours'])).toEqual({
      step: 'hours',
      afterId: '',
      cycleDone: false,
    });
    expect(nextTargetRecruitCursor('hours', 3, 'x', 400, ['applicants', 'hours'])).toEqual({
      step: 'applicants',
      afterId: '',
      cycleDone: true,
    });
  });
});

describe('weekBoundsUtc', () => {
  it('uses Monday–Sunday UTC for imported hours', () => {
    const week = weekBoundsUtc('2026-01-07');
    expect(week.periodStart.toISOString().slice(0, 10)).toBe('2026-01-05');
    expect(week.periodEnd.toISOString().slice(0, 10)).toBe('2026-01-11');
  });
});
