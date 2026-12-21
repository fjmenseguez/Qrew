import { Inject, Injectable } from '@nestjs/common';
import {
  DEFAULT_SUBMISSION_STAGES,
  MODULE_KEYS,
  type CandidateRecord,
  type JobRecord,
  type PipelineStageRecord,
  type SavedViewRecord,
  type SubmissionRecord,
  type SubmissionRail,
} from '@qrew/types';
import { conflict, notFound, validationError } from '../../common/app.exception.js';
import { newId } from '../../common/ids.js';
import {
  columnClauses,
  insensitiveContains,
  orderByField,
  paginationMeta,
  parseListQuery,
} from '../../common/pagination.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { sanitizeRichText } from './rich-text.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type CandidateStatus = 'ACTIVE' | 'ARCHIVED';
type JobStatus = 'DRAFT' | 'OPEN' | 'ON_HOLD' | 'CLOSED';
type EmploymentType = 'FULL_TIME' | 'CONTRACT';
type RemoteType = 'ONSITE' | 'HYBRID' | 'REMOTE';
type SkillLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED' | 'EXPERT';
type SkillVerification = 'UNVERIFIED' | 'SELF_REPORTED' | 'VERIFIED';
type RequirementPriority = 'REQUIRED' | 'PREFERRED';

@Injectable()
export class RecruitingService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async listCandidates(
    organizationId: string,
    query: Record<string, string | undefined>,
  ) {
    const list = parseListQuery(query);
    const status = this.optionalEnum(
      query.status,
      ['ACTIVE', 'ARCHIVED'] as const,
      'status',
    ) as CandidateStatus | undefined;
    const extras = columnClauses(list.columns, {
      name: (value) => ({
        OR: [{ firstName: insensitiveContains(value) }, { lastName: insensitiveContains(value) }],
      }),
      title: (value) => ({ currentTitle: insensitiveContains(value) }),
      status: (value) =>
        value === 'ACTIVE' || value === 'ARCHIVED' ? { status: value as CandidateStatus } : null,
    });
    const where = {
      organizationId,
      deletedAt: null,
      ...(status ? { status } : {}),
      ...(query.q?.trim()
        ? {
            OR: [
              { firstName: { contains: query.q.trim(), mode: 'insensitive' as const } },
              { lastName: { contains: query.q.trim(), mode: 'insensitive' as const } },
              { email: { contains: query.q.trim(), mode: 'insensitive' as const } },
              { currentTitle: { contains: query.q.trim(), mode: 'insensitive' as const } },
            ],
          }
        : {}),
      ...(extras.length > 0 ? { AND: extras } : {}),
    };
    const orderBy =
      list.sort === 'name' && list.order
        ? { lastName: list.order }
        : list.sort === 'title' && list.order
          ? { currentTitle: list.order }
          : orderByField(list.sort, list.order, ['status', 'updatedAt'], { updatedAt: 'desc' });
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.candidate.count({ where }),
      this.prisma.candidate.findMany({
        where,
        orderBy,
        skip: list.skip,
        take: list.pageSize,
      }),
    ]);
    return {
      data: rows.map((row) => this.toCandidateList(row)),
      pagination: paginationMeta(list.page, list.pageSize, total),
    };
  }

  async getCandidate(organizationId: string, id: string): Promise<CandidateRecord> {
    const candidate = await this.prisma.candidate.findFirst({
      where: { id, organizationId, deletedAt: null },
      include: {
        experiences: { orderBy: { startDate: 'desc' } },
        education: { orderBy: { startDate: 'desc' } },
        skills: { include: { skill: true } },
        resumes: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!candidate) {
      throw notFound('Candidate not found.');
    }
    return this.toCandidate(candidate);
  }

  async createCandidate(
    organizationId: string,
    actorUserId: string,
    body: Record<string, unknown>,
  ) {
    const firstName = this.requiredString(body.firstName, 'firstName');
    const lastName = this.requiredString(body.lastName, 'lastName');
    const email = this.requiredString(body.email, 'email').toLowerCase();
    if (!EMAIL.test(email)) {
      throw validationError('A valid email is required.');
    }
    await this.assertUniqueEmail(organizationId, email);
    const rest = this.parseCandidateInput(body, false);
    const candidate = await this.prisma.candidate.create({
      data: {
        id: newId(),
        organizationId,
        firstName,
        lastName,
        email,
        ...rest,
        ownerUserId: this.optionalString(body.ownerUserId) ?? actorUserId,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      },
    });
    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'CandidateCreated',
      resourceType: 'candidate',
      resourceId: candidate.id,
    });
    return this.getCandidate(organizationId, candidate.id);
  }

  async importCandidate(
    organizationId: string,
    actorUserId: string,
    body: Record<string, unknown>,
  ) {
    const candidate = await this.createCandidate(organizationId, actorUserId, body);
    const resumeText = this.optionalString(body.resumeText);
    if (resumeText) {
      await this.addResume(organizationId, actorUserId, candidate.id, {
        fileName: this.optionalString(body.resumeFileName) ?? 'imported-resume.txt',
        mimeType: 'text/plain',
        textContent: resumeText,
        isPrimary: true,
      });
    }
    return this.getCandidate(organizationId, candidate.id);
  }

  async updateCandidate(
    organizationId: string,
    actorUserId: string,
    id: string,
    body: Record<string, unknown>,
  ) {
    await this.requireCandidate(organizationId, id);
    const input = this.parseCandidateInput(body, false);
    if (input.email) {
      await this.assertUniqueEmail(organizationId, input.email, id);
    }
    await this.prisma.candidate.update({
      where: { id },
      data: { ...input, updatedBy: actorUserId },
    });
    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'CandidateUpdated',
      resourceType: 'candidate',
      resourceId: id,
    });
    return this.getCandidate(organizationId, id);
  }

  async archiveCandidate(organizationId: string, actorUserId: string, id: string) {
    await this.requireCandidate(organizationId, id);
    await this.prisma.candidate.update({
      where: { id },
      data: { deletedAt: new Date(), status: 'ARCHIVED', updatedBy: actorUserId },
    });
    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'CandidateArchived',
      resourceType: 'candidate',
      resourceId: id,
    });
    return { ok: true };
  }

  async addExperience(
    organizationId: string,
    actorUserId: string,
    candidateId: string,
    body: Record<string, unknown>,
  ) {
    await this.requireCandidate(organizationId, candidateId);
    const company = this.requiredString(body.company, 'company');
    const title = this.requiredString(body.title, 'title');
    await this.prisma.candidateExperience.create({
      data: {
        id: newId(),
        candidateId,
        company,
        title,
        startDate: this.parseDate(body.startDate),
        endDate: this.parseDate(body.endDate),
        current: Boolean(body.current),
        summary: this.optionalString(body.summary),
      },
    });
    await this.touchCandidate(candidateId, actorUserId);
    return this.getCandidate(organizationId, candidateId);
  }

  async removeExperience(
    organizationId: string,
    actorUserId: string,
    candidateId: string,
    experienceId: string,
  ) {
    await this.requireCandidate(organizationId, candidateId);
    const deleted = await this.prisma.candidateExperience.deleteMany({
      where: { id: experienceId, candidateId },
    });
    if (!deleted.count) {
      throw notFound('Experience not found.');
    }
    await this.touchCandidate(candidateId, actorUserId);
    return this.getCandidate(organizationId, candidateId);
  }

  async addEducation(
    organizationId: string,
    actorUserId: string,
    candidateId: string,
    body: Record<string, unknown>,
  ) {
    await this.requireCandidate(organizationId, candidateId);
    await this.prisma.candidateEducation.create({
      data: {
        id: newId(),
        candidateId,
        school: this.requiredString(body.school, 'school'),
        degree: this.optionalString(body.degree),
        field: this.optionalString(body.field),
        startDate: this.parseDate(body.startDate),
        endDate: this.parseDate(body.endDate),
      },
    });
    await this.touchCandidate(candidateId, actorUserId);
    return this.getCandidate(organizationId, candidateId);
  }

  async removeEducation(
    organizationId: string,
    actorUserId: string,
    candidateId: string,
    educationId: string,
  ) {
    await this.requireCandidate(organizationId, candidateId);
    const deleted = await this.prisma.candidateEducation.deleteMany({
      where: { id: educationId, candidateId },
    });
    if (!deleted.count) {
      throw notFound('Education not found.');
    }
    await this.touchCandidate(candidateId, actorUserId);
    return this.getCandidate(organizationId, candidateId);
  }

  async addSkill(
    organizationId: string,
    actorUserId: string,
    candidateId: string,
    body: Record<string, unknown>,
  ) {
    await this.requireCandidate(organizationId, candidateId);
    const skill = await this.ensureSkill(organizationId, this.requiredString(body.name, 'name'));
    try {
      await this.prisma.candidateSkill.create({
        data: {
          id: newId(),
          candidateId,
          skillId: skill.id,
          level: (this.optionalEnum(body.level, ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT'], 'level') ??
            'INTERMEDIATE') as SkillLevel,
          years: this.optionalInt(body.years),
          lastUsed: this.parseDate(body.lastUsed),
          verificationState: (this.optionalEnum(
            body.verificationState,
            ['UNVERIFIED', 'SELF_REPORTED', 'VERIFIED'],
            'verificationState',
          ) ?? 'SELF_REPORTED') as SkillVerification,
        },
      });
    } catch {
      throw conflict('This skill is already on the candidate.');
    }
    await this.touchCandidate(candidateId, actorUserId);
    return this.getCandidate(organizationId, candidateId);
  }

  async removeSkill(
    organizationId: string,
    actorUserId: string,
    candidateId: string,
    skillRowId: string,
  ) {
    await this.requireCandidate(organizationId, candidateId);
    const deleted = await this.prisma.candidateSkill.deleteMany({
      where: { id: skillRowId, candidateId },
    });
    if (!deleted.count) {
      throw notFound('Candidate skill not found.');
    }
    await this.touchCandidate(candidateId, actorUserId);
    return this.getCandidate(organizationId, candidateId);
  }

  async addResume(
    organizationId: string,
    actorUserId: string,
    candidateId: string,
    body: {
      fileName?: string;
      mimeType?: string;
      textContent?: string | null;
      isPrimary?: boolean;
    },
  ) {
    await this.requireCandidate(organizationId, candidateId);
    const fileName = body.fileName?.trim() || 'resume.txt';
    const isPrimary = Boolean(body.isPrimary);
    if (isPrimary) {
      await this.prisma.candidateResume.updateMany({
        where: { candidateId },
        data: { isPrimary: false },
      });
    }
    await this.prisma.candidateResume.create({
      data: {
        id: newId(),
        candidateId,
        fileName,
        mimeType: body.mimeType?.trim() || 'text/plain',
        textContent: body.textContent ?? null,
        isPrimary,
      },
    });
    await this.touchCandidate(candidateId, actorUserId);
    return this.getCandidate(organizationId, candidateId);
  }

  async listJobs(
    organizationId: string,
    query: Record<string, string | undefined>,
  ) {
    const list = parseListQuery(query);
    const status = this.optionalEnum(
      query.status,
      ['DRAFT', 'OPEN', 'ON_HOLD', 'CLOSED'] as const,
      'status',
    ) as JobStatus | undefined;
    const extras = columnClauses(list.columns, {
      title: (value) => ({ title: insensitiveContains(value) }),
      status: (value) =>
        (['DRAFT', 'OPEN', 'ON_HOLD', 'CLOSED'] as string[]).includes(value)
          ? { status: value as JobStatus }
          : null,
      visibility: (value) => {
        const published = /pub/i.test(value);
        const internal = /int|priv/i.test(value);
        if (published === internal) {
          return null;
        }
        return { isPublished: published };
      },
      location: (value) => ({ location: insensitiveContains(value) }),
    });
    const where = {
      organizationId,
      deletedAt: null,
      ...(status ? { status } : {}),
      ...(query.q?.trim()
        ? { title: { contains: query.q.trim(), mode: 'insensitive' as const } }
        : {}),
      ...(query.accountId ? { accountId: query.accountId } : {}),
      ...(extras.length > 0 ? { AND: extras } : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.job.count({ where }),
      this.prisma.job.findMany({
        where,
        orderBy: orderByField(
          list.sort === 'visibility' ? 'isPublished' : list.sort,
          list.order,
          ['title', 'status', 'isPublished', 'location', 'updatedAt'],
          { updatedAt: 'desc' },
        ),
        skip: list.skip,
        take: list.pageSize,
      }),
    ]);
    return {
      data: rows.map((row) => this.toJobList(row)),
      pagination: paginationMeta(list.page, list.pageSize, total),
    };
  }

  async getJob(organizationId: string, id: string): Promise<JobRecord> {
    const job = await this.prisma.job.findFirst({
      where: { id, organizationId, deletedAt: null },
      include: { requirements: { include: { skill: true } } },
    });
    if (!job) {
      throw notFound('Job not found.');
    }
    return this.toJob(job);
  }

  async createJob(organizationId: string, actorUserId: string, body: Record<string, unknown>) {
    const title = this.requiredString(body.title, 'title');
    const rest = this.parseJobInput(body, false);
    const job = await this.prisma.job.create({
      data: {
        id: newId(),
        organizationId,
        title,
        ...rest,
        ownerUserId: this.optionalString(body.ownerUserId) ?? actorUserId,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      },
    });
    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'JobCreated',
      resourceType: 'job',
      resourceId: job.id,
    });
    return this.getJob(organizationId, job.id);
  }

  async updateJob(
    organizationId: string,
    actorUserId: string,
    id: string,
    body: Record<string, unknown>,
  ) {
    await this.requireJob(organizationId, id);
    const input = this.parseJobInput(body, false);
    await this.prisma.job.update({
      where: { id },
      data: { ...input, updatedBy: actorUserId },
    });
    return this.getJob(organizationId, id);
  }

  async archiveJob(organizationId: string, actorUserId: string, id: string) {
    await this.requireJob(organizationId, id);
    await this.prisma.job.update({
      where: { id },
      data: { deletedAt: new Date(), status: 'CLOSED', updatedBy: actorUserId },
    });
    return { ok: true };
  }

  async addRequirement(
    organizationId: string,
    actorUserId: string,
    jobId: string,
    body: Record<string, unknown>,
  ) {
    await this.requireJob(organizationId, jobId);
    const skill = await this.ensureSkill(organizationId, this.requiredString(body.name, 'name'));
    try {
      await this.prisma.jobSkillRequirement.create({
        data: {
          id: newId(),
          jobId,
          skillId: skill.id,
          priority: (this.optionalEnum(body.priority, ['REQUIRED', 'PREFERRED'], 'priority') ??
            'REQUIRED') as RequirementPriority,
          minLevel: this.optionalEnum(
            body.minLevel,
            ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT'],
            'minLevel',
          ) as SkillLevel | undefined,
          minYears: this.optionalInt(body.minYears),
          weight: this.optionalInt(body.weight) ?? 1,
        },
      });
    } catch {
      throw conflict('This skill is already a requirement.');
    }
    await this.prisma.job.update({ where: { id: jobId }, data: { updatedBy: actorUserId } });
    return this.getJob(organizationId, jobId);
  }

  async removeRequirement(
    organizationId: string,
    actorUserId: string,
    jobId: string,
    requirementId: string,
  ) {
    await this.requireJob(organizationId, jobId);
    const deleted = await this.prisma.jobSkillRequirement.deleteMany({
      where: { id: requirementId, jobId },
    });
    if (!deleted.count) {
      throw notFound('Requirement not found.');
    }
    await this.prisma.job.update({ where: { id: jobId }, data: { updatedBy: actorUserId } });
    return this.getJob(organizationId, jobId);
  }

  async listPipeline(organizationId: string): Promise<PipelineStageRecord[]> {
    await this.ensurePipeline(organizationId);
    const rows = await this.prisma.submissionPipelineStage.findMany({
      where: { organizationId },
      orderBy: { sortOrder: 'asc' },
    });
    return rows.map((row) => ({
      key: row.key,
      name: row.name,
      sortOrder: row.sortOrder,
      rail: row.rail as SubmissionRail,
    }));
  }

  async replacePipeline(
    organizationId: string,
    actorUserId: string,
    stages: Array<{ key?: string; name?: string; rail?: string }>,
  ) {
    if (!Array.isArray(stages) || stages.length === 0) {
      throw validationError('At least one pipeline stage is required.');
    }
    const normalized = stages.map((stage, index) => {
      const key = (stage.key ?? '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
      const name = (stage.name ?? '').trim();
      if (!key || !name) {
        throw validationError('Each stage needs a key and name.');
      }
      const rail = (stage.rail ?? 'info') as SubmissionRail;
      if (!['info', 'purple', 'success', 'danger', 'muted'].includes(rail)) {
        throw validationError('Invalid stage rail.');
      }
      return { key, name, sortOrder: index, rail };
    });
    const keys = new Set(normalized.map((stage) => stage.key));
    if (keys.size !== normalized.length) {
      throw validationError('Pipeline stage keys must be unique.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.submissionPipelineStage.deleteMany({ where: { organizationId } });
      await tx.submissionPipelineStage.createMany({
        data: normalized.map((stage) => ({
          id: newId(),
          organizationId,
          ...stage,
        })),
      });
    });
    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'PipelineUpdated',
      resourceType: 'pipeline',
      resourceId: organizationId,
    });
    return this.listPipeline(organizationId);
  }

  async listSubmissions(organizationId: string, query: { jobId?: string }) {
    await this.ensurePipeline(organizationId);
    const rows = await this.prisma.submission.findMany({
      where: {
        organizationId,
        deletedAt: null,
        ...(query.jobId ? { jobId: query.jobId } : {}),
      },
      include: { candidate: true, job: true },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((row) => this.toSubmission(row));
  }

  async createSubmission(
    organizationId: string,
    actorUserId: string,
    body: { candidateId?: string; jobId?: string },
  ) {
    if (!body.candidateId || !body.jobId) {
      throw validationError('candidateId and jobId are required.');
    }
    await this.requireCandidate(organizationId, body.candidateId);
    await this.requireJob(organizationId, body.jobId);
    const pipeline = await this.listPipeline(organizationId);
    const firstStage = pipeline[0]?.key;
    if (!firstStage) {
      throw validationError('Configure a submission pipeline first.');
    }
    try {
      const submission = await this.prisma.submission.create({
        data: {
          id: newId(),
          organizationId,
          candidateId: body.candidateId,
          jobId: body.jobId,
          stageKey: firstStage,
          ownerUserId: actorUserId,
          createdBy: actorUserId,
          updatedBy: actorUserId,
          history: {
            create: {
              id: newId(),
              toStage: firstStage,
              actorUserId,
            },
          },
        },
      });
      await this.audit.record({
        organizationId,
        actorUserId,
        action: 'SubmissionCreated',
        resourceType: 'submission',
        resourceId: submission.id,
      });
      const rows = await this.listSubmissions(organizationId, {});
      return rows.find((row) => row.id === submission.id)!;
    } catch {
      throw conflict('This candidate is already submitted to the job.');
    }
  }

  async moveSubmission(
    organizationId: string,
    actorUserId: string,
    id: string,
    stageKey: string | undefined,
  ) {
    if (!stageKey) {
      throw validationError('stageKey is required.');
    }
    const submission = await this.prisma.submission.findFirst({
      where: { id, organizationId, deletedAt: null },
    });
    if (!submission) {
      throw notFound('Submission not found.');
    }
    const pipeline = await this.listPipeline(organizationId);
    if (!pipeline.some((stage) => stage.key === stageKey)) {
      throw validationError('Unknown pipeline stage.');
    }
    if (submission.stageKey === stageKey) {
      const rows = await this.listSubmissions(organizationId, {});
      return rows.find((row) => row.id === id)!;
    }
    await this.prisma.$transaction([
      this.prisma.submission.update({
        where: { id },
        data: { stageKey, updatedBy: actorUserId },
      }),
      this.prisma.submissionStageHistory.create({
        data: {
          id: newId(),
          submissionId: id,
          fromStage: submission.stageKey,
          toStage: stageKey,
          actorUserId,
        },
      }),
    ]);
    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'SubmissionStageChanged',
      resourceType: 'submission',
      resourceId: id,
      metadata: { from: submission.stageKey, to: stageKey },
    });
    const rows = await this.listSubmissions(organizationId, {});
    const moved = rows.find((row) => row.id === id);
    if (!moved) {
      throw notFound('Submission not found.');
    }
    return moved;
  }

  async listViews(organizationId: string, userId: string): Promise<SavedViewRecord[]> {
    const rows = await this.prisma.savedView.findMany({
      where: { organizationId, userId, moduleKey: MODULE_KEYS.RECRUITING },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      filters: (row.filters ?? {}) as SavedViewRecord['filters'],
    }));
  }

  async createView(
    organizationId: string,
    userId: string,
    body: { name?: string; filters?: SavedViewRecord['filters'] },
  ) {
    const name = body.name?.trim();
    if (!name) {
      throw validationError('View name is required.');
    }
    const row = await this.prisma.savedView.create({
      data: {
        id: newId(),
        organizationId,
        userId,
        moduleKey: MODULE_KEYS.RECRUITING,
        name,
        filters: body.filters ?? {},
      },
    });
    return { id: row.id, name: row.name, filters: (row.filters ?? {}) as SavedViewRecord['filters'] };
  }

  async deleteView(organizationId: string, userId: string, id: string) {
    const deleted = await this.prisma.savedView.deleteMany({
      where: { id, organizationId, userId },
    });
    if (!deleted.count) {
      throw notFound('Saved view not found.');
    }
    return { ok: true };
  }

  async ensurePipeline(organizationId: string) {
    const count = await this.prisma.submissionPipelineStage.count({ where: { organizationId } });
    if (count > 0) {
      return;
    }
    await this.prisma.submissionPipelineStage.createMany({
      data: DEFAULT_SUBMISSION_STAGES.map((stage) => ({
        id: newId(),
        organizationId,
        key: stage.key,
        name: stage.name,
        sortOrder: stage.sortOrder,
        rail: stage.rail,
      })),
    });
  }

  private async requireCandidate(organizationId: string, id: string) {
    const row = await this.prisma.candidate.findFirst({
      where: { id, organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!row) {
      throw notFound('Candidate not found.');
    }
  }

  private async requireJob(organizationId: string, id: string) {
    const row = await this.prisma.job.findFirst({
      where: { id, organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!row) {
      throw notFound('Job not found.');
    }
  }

  private async assertUniqueEmail(organizationId: string, email: string, excludeId?: string) {
    const existing = await this.prisma.candidate.findFirst({
      where: { organizationId, email, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
    });
    if (existing) {
      throw conflict('A candidate with this email already exists.');
    }
  }

  private async ensureSkill(organizationId: string, name: string) {
    const existing = await this.prisma.skill.findUnique({
      where: { organizationId_name: { organizationId, name } },
    });
    if (existing) {
      return existing;
    }
    return this.prisma.skill.create({
      data: { id: newId(), organizationId, name },
    });
  }

  private async touchCandidate(id: string, actorUserId: string) {
    await this.prisma.candidate.update({ where: { id }, data: { updatedBy: actorUserId } });
  }

  private parseCandidateInput(body: Record<string, unknown>, required: boolean) {
    const firstName = required
      ? this.requiredString(body.firstName, 'firstName')
      : this.optionalString(body.firstName);
    const lastName = required
      ? this.requiredString(body.lastName, 'lastName')
      : this.optionalString(body.lastName);
    const emailRaw = required
      ? this.requiredString(body.email, 'email')
      : this.optionalString(body.email);
    const email = emailRaw?.toLowerCase();
    if (email && !EMAIL.test(email)) {
      throw validationError('A valid email is required.');
    }
    const status = this.optionalEnum(body.status, ['ACTIVE', 'ARCHIVED'], 'status') as
      | CandidateStatus
      | undefined;
    return {
      ...(firstName ? { firstName } : {}),
      ...(lastName ? { lastName } : {}),
      ...(email ? { email } : {}),
      ...(body.phone !== undefined ? { phone: this.optionalString(body.phone) } : {}),
      ...(body.location !== undefined ? { location: this.optionalString(body.location) } : {}),
      ...(body.timezone !== undefined ? { timezone: this.optionalString(body.timezone) } : {}),
      ...(body.linkedinUrl !== undefined ? { linkedinUrl: this.optionalString(body.linkedinUrl) } : {}),
      ...(body.portfolioUrl !== undefined
        ? { portfolioUrl: this.optionalString(body.portfolioUrl) }
        : {}),
      ...(body.currentCompany !== undefined
        ? { currentCompany: this.optionalString(body.currentCompany) }
        : {}),
      ...(body.currentTitle !== undefined
        ? { currentTitle: this.optionalString(body.currentTitle) }
        : {}),
      ...(body.seniority !== undefined ? { seniority: this.optionalString(body.seniority) } : {}),
      ...(body.englishLevel !== undefined
        ? { englishLevel: this.optionalString(body.englishLevel) }
        : {}),
      ...(body.compensationExpectation !== undefined
        ? { compensationExpectation: this.optionalString(body.compensationExpectation) }
        : {}),
      ...(body.currency !== undefined ? { currency: this.optionalString(body.currency) } : {}),
      ...(body.availability !== undefined
        ? { availability: this.optionalString(body.availability) }
        : {}),
      ...(body.source !== undefined ? { source: this.optionalString(body.source) } : {}),
      ...(status ? { status } : {}),
    };
  }

  private parseJobInput(body: Record<string, unknown>, required: boolean) {
    const title = required ? this.requiredString(body.title, 'title') : this.optionalString(body.title);
    return {
      ...(title ? { title } : {}),
      ...(body.description !== undefined ? { description: sanitizeRichText(this.optionalString(body.description)) } : {}),
      ...(typeof body.isPublished === 'boolean'
        ? {
            isPublished: body.isPublished,
            publishedAt: body.isPublished ? new Date() : null,
          }
        : {}),
      ...(this.optionalEnum(body.status, ['DRAFT', 'OPEN', 'ON_HOLD', 'CLOSED'], 'status')
        ? { status: this.optionalEnum(body.status, ['DRAFT', 'OPEN', 'ON_HOLD', 'CLOSED'], 'status') as JobStatus }
        : {}),
      ...(this.optionalEnum(body.employmentType, ['FULL_TIME', 'CONTRACT'], 'employmentType')
        ? {
            employmentType: this.optionalEnum(
              body.employmentType,
              ['FULL_TIME', 'CONTRACT'],
              'employmentType',
            ) as EmploymentType,
          }
        : {}),
      ...(body.openings !== undefined ? { openings: this.optionalInt(body.openings) ?? 1 } : {}),
      ...(body.location !== undefined ? { location: this.optionalString(body.location) } : {}),
      ...(this.optionalEnum(body.remoteType, ['ONSITE', 'HYBRID', 'REMOTE'], 'remoteType')
        ? {
            remoteType: this.optionalEnum(
              body.remoteType,
              ['ONSITE', 'HYBRID', 'REMOTE'],
              'remoteType',
            ) as RemoteType,
          }
        : {}),
      ...(body.compensationMin !== undefined
        ? { compensationMin: this.optionalInt(body.compensationMin) }
        : {}),
      ...(body.compensationMax !== undefined
        ? { compensationMax: this.optionalInt(body.compensationMax) }
        : {}),
      ...(body.currency !== undefined ? { currency: this.optionalString(body.currency) } : {}),
      ...(body.priority !== undefined
        ? { priority: this.optionalString(body.priority) ?? 'NORMAL' }
        : {}),
      ...(body.accountId !== undefined ? { accountId: this.optionalString(body.accountId) ?? null } : {}),
    };
  }

  private toCandidateList(row: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    currentTitle: string | null;
    currentCompany: string | null;
    status: string;
    ownerUserId: string | null;
    updatedAt: Date;
  }) {
    return {
      id: row.id,
      firstName: row.firstName,
      lastName: row.lastName,
      email: row.email,
      currentTitle: row.currentTitle,
      currentCompany: row.currentCompany,
      status: row.status,
      ownerUserId: row.ownerUserId,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toCandidate(
    row: Parameters<RecruitingService['toCandidateList']>[0] & {
      phone: string | null;
      location: string | null;
      timezone: string | null;
      linkedinUrl: string | null;
      portfolioUrl: string | null;
      seniority: string | null;
      englishLevel: string | null;
      compensationExpectation: string | null;
      currency: string | null;
      availability: string | null;
      source: string | null;
      experiences: Array<{
        id: string;
        company: string;
        title: string;
        startDate: Date | null;
        endDate: Date | null;
        current: boolean;
        summary: string | null;
      }>;
      education: Array<{
        id: string;
        school: string;
        degree: string | null;
        field: string | null;
        startDate: Date | null;
        endDate: Date | null;
      }>;
      skills: Array<{
        id: string;
        skillId: string;
        level: string;
        years: number | null;
        lastUsed: Date | null;
        verificationState: string;
        skill: { name: string };
      }>;
      resumes: Array<{
        id: string;
        fileName: string;
        mimeType: string;
        textContent: string | null;
        isPrimary: boolean;
        storageKey: string | null;
        sizeBytes: number | null;
        createdAt: Date;
      }>;
    },
  ): CandidateRecord {
    return {
      ...this.toCandidateList(row),
      phone: row.phone,
      location: row.location,
      timezone: row.timezone,
      linkedinUrl: row.linkedinUrl,
      portfolioUrl: row.portfolioUrl,
      seniority: row.seniority,
      englishLevel: row.englishLevel,
      compensationExpectation: row.compensationExpectation,
      currency: row.currency,
      availability: row.availability,
      source: row.source,
      experiences: row.experiences.map((item) => ({
        id: item.id,
        company: item.company,
        title: item.title,
        startDate: this.isoDate(item.startDate),
        endDate: this.isoDate(item.endDate),
        current: item.current,
        summary: item.summary,
      })),
      education: row.education.map((item) => ({
        id: item.id,
        school: item.school,
        degree: item.degree,
        field: item.field,
        startDate: this.isoDate(item.startDate),
        endDate: this.isoDate(item.endDate),
      })),
      skills: row.skills.map((item) => ({
        id: item.id,
        skillId: item.skillId,
        name: item.skill.name,
        level: item.level,
        years: item.years,
        lastUsed: this.isoDate(item.lastUsed),
        verificationState: item.verificationState,
      })),
      resumes: row.resumes.map((item) => ({
        id: item.id,
        fileName: item.fileName,
        mimeType: item.mimeType,
        textContent: item.textContent,
        isPrimary: item.isPrimary,
        hasFile: item.storageKey !== null,
        sizeBytes: item.sizeBytes,
        createdAt: item.createdAt.toISOString(),
      })),
    };
  }

  private toJobList(row: {
    id: string;
    title: string;
    status: string;
    employmentType: string;
    location: string | null;
    remoteType: string;
    openings: number;
    ownerUserId: string | null;
    accountId: string | null;
    isPublished: boolean;
    publishedAt: Date | null;
    updatedAt: Date;
  }) {
    return {
      id: row.id,
      title: row.title,
      status: row.status,
      employmentType: row.employmentType,
      location: row.location,
      remoteType: row.remoteType,
      openings: row.openings,
      ownerUserId: row.ownerUserId,
      accountId: row.accountId,
      isPublished: row.isPublished,
      publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toJob(
    row: Parameters<RecruitingService['toJobList']>[0] & {
      description: string | null;
      compensationMin: number | null;
      compensationMax: number | null;
      currency: string | null;
      priority: string;
      requirements: Array<{
        id: string;
        skillId: string;
        priority: string;
        minLevel: string | null;
        minYears: number | null;
        weight: number;
        skill: { name: string };
      }>;
    },
  ): JobRecord {
    return {
      ...this.toJobList(row),
      description: row.description,
      compensationMin: row.compensationMin,
      compensationMax: row.compensationMax,
      currency: row.currency,
      priority: row.priority,
      requirements: row.requirements.map((item) => ({
        id: item.id,
        skillId: item.skillId,
        name: item.skill.name,
        priority: item.priority,
        minLevel: item.minLevel,
        minYears: item.minYears,
        weight: item.weight,
      })),
    };
  }

  private toSubmission(row: {
    id: string;
    candidateId: string;
    jobId: string;
    stageKey: string;
    ownerUserId: string | null;
    updatedAt: Date;
    candidate: { firstName: string; lastName: string };
    job: { title: string };
  }): SubmissionRecord {
    return {
      id: row.id,
      candidateId: row.candidateId,
      candidateName: `${row.candidate.firstName} ${row.candidate.lastName}`,
      jobId: row.jobId,
      jobTitle: row.job.title,
      stageKey: row.stageKey,
      ownerUserId: row.ownerUserId,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private requiredString(value: unknown, field: string) {
    const text = this.optionalString(value);
    if (!text) {
      throw validationError(`${field} is required.`);
    }
    return text;
  }

  private optionalString(value: unknown) {
    if (typeof value !== 'string') {
      return undefined;
    }
    const trimmed = value.trim();
    return trimmed.length ? trimmed : undefined;
  }

  private optionalInt(value: unknown) {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 0) {
      throw validationError('Expected a non-negative integer.');
    }
    return parsed;
  }

  private optionalEnum<T extends string>(value: unknown, allowed: readonly T[], field: string) {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    if (typeof value !== 'string' || !allowed.includes(value as T)) {
      throw validationError(`Invalid ${field}.`);
    }
    return value as T;
  }

  private parseDate(value: unknown) {
    const text = this.optionalString(value);
    if (!text) {
      return undefined;
    }
    const parsed = new Date(text);
    if (Number.isNaN(parsed.getTime())) {
      throw validationError('Invalid date.');
    }
    return parsed;
  }

  private isoDate(value: Date | null) {
    return value ? value.toISOString().slice(0, 10) : null;
  }
}
