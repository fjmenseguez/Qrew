import { newId } from '../../common/ids.js';
import {
  mapTargetRecruitCandidate,
  mapTargetRecruitJob,
  soqlFieldsForContact,
  soqlFieldsForJob,
  stripInvalidSoqlField,
  type TargetRecruitCandidateDraft,
  type TargetRecruitJobDraft,
  type TargetRecruitOasSummary,
} from './target-recruit-map.js';
import type { TargetRecruitClient } from './target-recruit-client.js';

export type TargetRecruitDb = {
  job: {
    findFirst: (args: {
      where: { organizationId: string; externalId: string; deletedAt: null };
      select: { id: true };
    }) => Promise<{ id: string } | null>;
    create: (args: { data: Record<string, unknown> }) => Promise<{ id: string }>;
    update: (args: { where: { id: string }; data: Record<string, unknown> }) => Promise<unknown>;
  };
  candidate: {
    findFirst: (args: {
      where: Record<string, unknown>;
      select: { id: true };
    }) => Promise<{ id: string } | null>;
    create: (args: { data: Record<string, unknown> }) => Promise<{ id: string }>;
    update: (args: { where: { id: string }; data: Record<string, unknown> }) => Promise<unknown>;
  };
  talentProfile: {
    findFirst: (args: {
      where: { organizationId: string; email: string; deletedAt: null };
      select: { id: true };
    }) => Promise<{ id: string } | null>;
  };
};

export type TargetRecruitSkip = { email?: string; externalId: string; reason: string };

export async function upsertTargetRecruitJob(
  db: TargetRecruitDb,
  organizationId: string,
  actorUserId: string | null,
  draft: TargetRecruitJobDraft,
): Promise<'created' | 'updated'> {
  const existing = await db.job.findFirst({
    where: { organizationId, externalId: draft.externalId, deletedAt: null },
    select: { id: true },
  });
  const data = {
    title: draft.title,
    description: draft.description,
    status: draft.status,
    employmentType: draft.employmentType,
    openings: draft.openings,
    location: draft.location,
    compensationMin: draft.compensationMin,
    compensationMax: draft.compensationMax,
    updatedBy: actorUserId,
    deletedAt: null,
  };
  if (existing) {
    await db.job.update({ where: { id: existing.id }, data });
    return 'updated';
  }
  await db.job.create({
    data: {
      id: newId(),
      organizationId,
      externalId: draft.externalId,
      createdBy: actorUserId,
      ...data,
    },
  });
  return 'created';
}

export async function upsertTargetRecruitCandidate(
  db: TargetRecruitDb,
  organizationId: string,
  actorUserId: string | null,
  draft: TargetRecruitCandidateDraft,
): Promise<'created' | 'updated' | 'skipped-employee'> {
  const employee = await db.talentProfile.findFirst({
    where: { organizationId, email: draft.email, deletedAt: null },
    select: { id: true },
  });
  if (employee) {
    return 'skipped-employee';
  }
  const byExternal = await db.candidate.findFirst({
    where: { organizationId, externalId: draft.externalId, deletedAt: null },
    select: { id: true },
  });
  const byEmail = byExternal
    ? null
    : await db.candidate.findFirst({
        where: { organizationId, email: draft.email, deletedAt: null },
        select: { id: true },
      });
  const existing = byExternal ?? byEmail;
  const data = {
    firstName: draft.firstName,
    lastName: draft.lastName,
    email: draft.email,
    phone: draft.phone,
    location: draft.location,
    currentTitle: draft.currentTitle,
    linkedinUrl: draft.linkedinUrl,
    source: draft.source,
    externalId: draft.externalId,
    updatedBy: actorUserId,
    deletedAt: null,
  };
  if (existing) {
    await db.candidate.update({ where: { id: existing.id }, data });
    return 'updated';
  }
  await db.candidate.create({
    data: {
      id: newId(),
      organizationId,
      createdBy: actorUserId,
      ...data,
    },
  });
  return 'created';
}

export async function queryWithOptionalFields(
  client: TargetRecruitClient,
  fields: string[],
  soqlFrom: string,
  deadline: number,
): Promise<{ records: unknown[]; timedOut: boolean; fetched: number }> {
  let current = [...fields];
  for (;;) {
    const soql = `SELECT ${current.join(', ')} ${soqlFrom}`;
    try {
      return await client.queryAll(soql, { deadline, pageLimit: 200 });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      const next = stripInvalidSoqlField(current, message);
      if (!next || next.length === 0) {
        throw error;
      }
      current = next;
    }
  }
}

export async function fetchJobs(
  client: TargetRecruitClient,
  summary: TargetRecruitOasSummary | null,
  deadline: number,
) {
  return queryWithOptionalFields(
    client,
    soqlFieldsForJob(summary),
    'FROM TR1__Job__c ORDER BY LastModifiedDate DESC',
    deadline,
  );
}

export async function fetchCandidates(
  client: TargetRecruitClient,
  summary: TargetRecruitOasSummary | null,
  deadline: number,
) {
  return queryWithOptionalFields(
    client,
    soqlFieldsForContact(summary),
    'FROM Contact WHERE Email != null ORDER BY LastModifiedDate DESC',
    deadline,
  );
}

export function mapJobRecords(records: unknown[]): TargetRecruitJobDraft[] {
  return records.map(mapTargetRecruitJob).filter((row): row is TargetRecruitJobDraft => Boolean(row));
}

export function mapCandidateRecords(records: unknown[]): TargetRecruitCandidateDraft[] {
  return records
    .map(mapTargetRecruitCandidate)
    .filter((row): row is TargetRecruitCandidateDraft => Boolean(row));
}
