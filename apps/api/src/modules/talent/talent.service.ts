import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import {
  canViewTalentCompensation,
  FEATURE_KEYS,
  MODULE_KEYS,
  ROLE_KEYS,
  type CareerEventRecord,
  type CareerGoalRecord,
  type CertificationRecord,
  type DomainEventJob,
  type PerformanceCycleRecord,
  type PerformanceReviewRecord,
  type SkillAssessmentRecord,
  type AllocationRecord,
  type TalentListItem,
  type TalentMatrixRecord,
  type TalentRecord,
  type TalentSkillRecord,
  type TalentSnapshot,
} from '@qrew/types';
import { conflict, featureNotEnabled, notFound, validationError } from '../../common/app.exception.js';
import { newId } from '../../common/ids.js';
import {
  columnClauses,
  insensitiveContains,
  orderByField,
  paginationMeta,
  parseListQuery,
} from '../../common/pagination.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { DomainEventService } from '../events/domain-event.service.js';
import { normalizeCountryCode } from '../timesheets/holiday-country.js';

const STATUSES = ['ACTIVE', 'BENCH', 'LEAVE', 'TERMINATED'] as const;
const EMPLOYMENT = ['FULL_TIME', 'CONTRACT'] as const;
const SALARY_PERIODS = ['MONTHLY', 'HOURLY', 'WEEKLY'] as const;
const LEVELS = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT'] as const;
const GOAL_STATUSES = ['OPEN', 'IN_PROGRESS', 'ACHIEVED', 'DROPPED'] as const;
const EVENT_TYPES = ['PROMOTION', 'ROLE_CHANGE', 'PLAN'] as const;
const CYCLE_STATUSES = ['DRAFT', 'OPEN', 'CLOSED'] as const;
const REVIEW_STATUSES = ['NOT_STARTED', 'SELF_REVIEW', 'MANAGER_REVIEW', 'CALIBRATION', 'COMPLETED'] as const;

const personInclude = {
  skills: {
    include: {
      skill: { select: { name: true } },
      assessments: { orderBy: { assessedAt: 'desc' as const }, take: 1 },
    },
  },
  certifications: { where: { deletedAt: null }, orderBy: { issuedAt: 'desc' as const } },
  careerGoals: { orderBy: { createdAt: 'desc' as const } },
  careerEvents: { orderBy: { occurredAt: 'desc' as const } },
  reviews: {
    include: {
      cycle: { select: { name: true } },
      talent: { select: { firstName: true, lastName: true } },
    },
    orderBy: { updatedAt: 'desc' as const },
  },
  allocations: {
    include: {
      request: { select: { title: true } },
      project: { select: { name: true } },
    },
    orderBy: { startDate: 'desc' as const },
  },
};

@Injectable()
export class TalentService implements OnModuleInit {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(DomainEventService) private readonly events: DomainEventService,
  ) {}

  onModuleInit() {
    this.events.registerHandler((event) => this.onDomainEvent(event));
  }

  async onDomainEvent(event: DomainEventJob & { actorUserId: string | null }) {
    if (event.name !== 'CandidateHired') {
      return;
    }
    await this.createFromPlacement(event.organizationId, event.actorUserId, event.resourceId);
  }

  async snapshot(organizationId: string): Promise<TalentSnapshot> {
    const soon = new Date();
    soon.setDate(soon.getDate() + 30);
    const [statusGroups, expiringCertifications] = await Promise.all([
      this.prisma.talentProfile.groupBy({
        by: ['status'],
        where: { organizationId, deletedAt: null },
        _count: { id: true },
        orderBy: { status: 'asc' },
      }),
      this.prisma.certification.count({
        where: {
          deletedAt: null,
          talent: { organizationId, deletedAt: null },
          expiresAt: { gte: new Date(), lte: soon },
        },
      }),
    ]);
    const countFor = (status: (typeof STATUSES)[number]) =>
      statusGroups.find((row) => row.status === status)?._count.id ?? 0;
    return {
      peopleCount: statusGroups.reduce((sum, row) => sum + row._count.id, 0),
      activeCount: countFor('ACTIVE'),
      benchCount: countFor('BENCH'),
      expiringCertifications,
    };
  }

  async listPeople(
    organizationId: string,
    actorUserId: string,
    query: Record<string, string | undefined>,
  ) {
    await this.backfillMissingUsers(organizationId, actorUserId);
    const list = parseListQuery(query);
    const status = this.optionalEnum(query.status, STATUSES, 'status');
    const employmentType = this.optionalEnum(query.employmentType, EMPLOYMENT, 'employmentType');
    const department = query.department?.trim();
    const location = query.location?.trim();
    const extras = columnClauses(list.columns, {
      name: (value) => ({
        OR: [{ firstName: insensitiveContains(value) }, { lastName: insensitiveContains(value) }],
      }),
      title: (value) => ({ jobTitle: insensitiveContains(value) }),
      department: (value) => ({ department: insensitiveContains(value) }),
      status: (value) => ({ status: insensitiveContains(value) }),
    });
    const where = {
      organizationId,
      deletedAt: null,
      ...(status ? { status } : {}),
      ...(employmentType ? { employmentType } : {}),
      ...(department ? { department: { contains: department, mode: 'insensitive' as const } } : {}),
      ...(location ? { location: { contains: location, mode: 'insensitive' as const } } : {}),
      ...(query.q?.trim()
        ? {
            OR: [
              { firstName: { contains: query.q.trim(), mode: 'insensitive' as const } },
              { lastName: { contains: query.q.trim(), mode: 'insensitive' as const } },
              { email: { contains: query.q.trim(), mode: 'insensitive' as const } },
              { personalEmail: { contains: query.q.trim(), mode: 'insensitive' as const } },
              { jobTitle: { contains: query.q.trim(), mode: 'insensitive' as const } },
              { department: { contains: query.q.trim(), mode: 'insensitive' as const } },
            ],
          }
        : {}),
      ...(extras.length > 0 ? { AND: extras } : {}),
    };
    const orderBy =
      list.sort === 'name' && list.order
        ? { lastName: list.order }
        : list.sort === 'title' && list.order
          ? { jobTitle: list.order }
          : orderByField(list.sort, list.order, ['department', 'status', 'updatedAt'], { lastName: 'asc' });
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.talentProfile.count({ where }),
      this.prisma.talentProfile.findMany({
        where,
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          personalEmail: true,
          jobTitle: true,
          department: true,
          status: true,
          employmentType: true,
          hireDate: true,
          updatedAt: true,
        },
        orderBy,
        skip: list.skip,
        take: list.pageSize,
      }),
    ]);
    return {
      data: rows.map((row) => this.toList(row)),
      pagination: paginationMeta(list.page, list.pageSize, total),
    };
  }

  async getPerson(organizationId: string, id: string, viewerRoles?: string[]): Promise<TalentRecord> {
    const row = await this.prisma.talentProfile.findFirst({
      where: { id, organizationId, deletedAt: null },
      include: personInclude,
    });
    if (!row) {
      throw notFound('Talent profile not found.');
    }
    return this.maskCompensation(this.toPerson(row), viewerRoles);
  }

  async createPerson(organizationId: string, actorUserId: string, body: Record<string, unknown>, viewerRoles?: string[]) {
    const email = this.requireEmail(body.email);
    await this.assertUniqueEmail(organizationId, email);
    if (body.personalEmail) {
      await this.assertUniqueEmail(organizationId, this.requireEmail(body.personalEmail));
    }
    const row = await this.prisma.talentProfile.create({
      data: {
        id: newId(),
        organizationId,
        firstName: this.requiredString(body.firstName, 'firstName'),
        lastName: this.requiredString(body.lastName, 'lastName'),
        email,
        ...this.parsePersonInput(body, viewerRoles),
        createdBy: actorUserId,
        updatedBy: actorUserId,
      },
      include: personInclude,
    });
    const userId = await this.ensurePersonUser(organizationId, actorUserId, row);
    if (userId && !row.userId) {
      await this.prisma.talentProfile.update({ where: { id: row.id }, data: { userId } });
    }
    await this.events.emit({
      organizationId,
      actorUserId,
      name: 'TalentCreated',
      resourceType: 'talent_profile',
      resourceId: row.id,
    });
    return this.maskCompensation(this.toPerson(row), viewerRoles);
  }

  async updatePerson(
    organizationId: string,
    actorUserId: string,
    id: string,
    body: Record<string, unknown>,
    viewerRoles?: string[],
  ) {
    const existing = await this.requirePerson(organizationId, id);
    if (body.email !== undefined) {
      await this.assertUniqueEmail(organizationId, this.requireEmail(body.email), id);
    }
    if (body.personalEmail !== undefined && body.personalEmail) {
      await this.assertUniqueEmail(organizationId, this.requireEmail(body.personalEmail), id);
    }
    const nextStatus = this.optionalEnum(body.status, STATUSES, 'status');
    const row = await this.prisma.talentProfile.update({
      where: { id },
      data: {
        ...(body.firstName !== undefined ? { firstName: this.requiredString(body.firstName, 'firstName') } : {}),
        ...(body.lastName !== undefined ? { lastName: this.requiredString(body.lastName, 'lastName') } : {}),
        ...(body.email !== undefined ? { email: this.requireEmail(body.email) } : {}),
        ...this.parsePersonInput(body, viewerRoles),
        updatedBy: actorUserId,
      },
      include: personInclude,
    });
    await this.events.emit({
      organizationId,
      actorUserId,
      name: 'TalentUpdated',
      resourceType: 'talent_profile',
      resourceId: id,
    });
    if (nextStatus && nextStatus !== existing.status) {
      await this.events.emit({
        organizationId,
        actorUserId,
        name: 'TalentStatusChanged',
        resourceType: 'talent_profile',
        resourceId: id,
      });
      const userId = existing.userId ?? row.userId;
      if (userId && nextStatus === 'TERMINATED') {
        await this.setPersonMembershipStatus(organizationId, actorUserId, userId, 'DISABLED');
      } else if (userId && existing.status === 'TERMINATED' && nextStatus === 'ACTIVE') {
        await this.setPersonMembershipStatus(organizationId, actorUserId, userId, 'ACTIVE');
      }
    }
    return this.maskCompensation(this.toPerson(row), viewerRoles);
  }

  async archivePerson(organizationId: string, actorUserId: string, id: string) {
    await this.requirePerson(organizationId, id);
    await this.prisma.talentProfile.update({
      where: { id },
      data: { deletedAt: new Date(), updatedBy: actorUserId },
    });
    return { ok: true };
  }

  async createFromPlacement(organizationId: string, actorUserId: string | null, placementId: string) {
    const talentEnabled = await this.prisma.organizationModule.findUnique({
      where: { organizationId_moduleKey: { organizationId, moduleKey: MODULE_KEYS.TALENT } },
    });
    if (!talentEnabled?.enabled) {
      return null;
    }
    const existing = await this.prisma.talentProfile.findFirst({
      where: { organizationId, placementId, deletedAt: null },
      include: personInclude,
    });
    if (existing) {
      return this.toPerson(existing);
    }
    const placement = await this.prisma.placement.findFirst({
      where: { id: placementId, organizationId },
      include: { job: true },
    });
    if (!placement) {
      return null;
    }
    const candidate = await this.prisma.candidate.findFirst({
      where: { id: placement.candidateId, organizationId, deletedAt: null },
      include: { skills: { include: { skill: true } } },
    });
    if (!candidate) {
      return null;
    }
    const byEmail = await this.prisma.talentProfile.findFirst({
      where: { organizationId, email: candidate.email.toLowerCase(), deletedAt: null },
      include: personInclude,
    });
    if (byEmail) {
      const linked = await this.prisma.talentProfile.update({
        where: { id: byEmail.id },
        data: {
          placementId,
          candidateId: candidate.id,
          jobTitle: byEmail.jobTitle ?? placement.job.title,
          hireDate: byEmail.hireDate ?? placement.startDate,
          updatedBy: actorUserId,
        },
        include: personInclude,
      });
      return this.toPerson(linked);
    }
    const created = await this.prisma.$transaction(async (tx) => {
      const profile = await tx.talentProfile.create({
        data: {
          id: newId(),
          organizationId,
          candidateId: candidate.id,
          placementId,
          firstName: candidate.firstName,
          lastName: candidate.lastName,
          email: candidate.email.toLowerCase(),
          jobTitle: placement.job.title,
          seniority: candidate.seniority,
          location: candidate.location,
          timezone: candidate.timezone,
          hireDate: placement.startDate,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        },
      });
      if (candidate.skills.length) {
        await tx.talentSkill.createMany({
          data: candidate.skills.map((item) => ({
            id: newId(),
            talentProfileId: profile.id,
            skillId: item.skillId,
            level: item.level,
            years: item.years,
            lastUsed: item.lastUsed,
            verified: item.verificationState === 'VERIFIED',
          })),
        });
      }
      return tx.talentProfile.findFirstOrThrow({
        where: { id: profile.id },
        include: personInclude,
      });
    });
    await this.events.emit({
      organizationId,
      actorUserId,
      name: 'TalentCreated',
      resourceType: 'talent_profile',
      resourceId: created.id,
    });
    return this.toPerson(created);
  }

  async addSkill(
    organizationId: string,
    actorUserId: string,
    personId: string,
    features: string[],
    body: Record<string, unknown>,
  ) {
    this.assertFeature(features, FEATURE_KEYS.TALENT_SKILLS);
    await this.requirePerson(organizationId, personId);
    const skill = await this.ensureSkill(organizationId, this.requiredString(body.name, 'name'));
    try {
      await this.prisma.talentSkill.create({
        data: {
          id: newId(),
          talentProfileId: personId,
          skillId: skill.id,
          level: this.optionalEnum(body.level, LEVELS, 'level') ?? 'INTERMEDIATE',
          years: this.optionalInt(body.years) ?? null,
          verified: body.verified === true,
          verifierUserId: body.verified === true ? actorUserId : null,
          lastUsed: this.parseDate(body.lastUsed) ?? null,
        },
      });
    } catch {
      throw conflict('This skill is already on the profile.');
    }
    await this.events.emit({
      organizationId,
      actorUserId,
      name: 'TalentSkillChanged',
      resourceType: 'talent_profile',
      resourceId: personId,
    });
    return this.getPerson(organizationId, personId);
  }

  async updateSkill(
    organizationId: string,
    actorUserId: string,
    personId: string,
    skillRowId: string,
    features: string[],
    body: Record<string, unknown>,
  ) {
    this.assertFeature(features, FEATURE_KEYS.TALENT_SKILLS);
    await this.requirePerson(organizationId, personId);
    const existing = await this.prisma.talentSkill.findFirst({
      where: { id: skillRowId, talentProfileId: personId },
    });
    if (!existing) {
      throw notFound('Talent skill not found.');
    }
    await this.prisma.talentSkill.update({
      where: { id: skillRowId },
      data: {
        ...(this.optionalEnum(body.level, LEVELS, 'level')
          ? { level: this.optionalEnum(body.level, LEVELS, 'level') }
          : {}),
        ...(body.years !== undefined ? { years: this.optionalInt(body.years) ?? null } : {}),
        ...(body.verified !== undefined
          ? { verified: body.verified === true, verifierUserId: body.verified === true ? actorUserId : null }
          : {}),
        ...(body.lastUsed !== undefined ? { lastUsed: this.parseDate(body.lastUsed) ?? null } : {}),
      },
    });
    await this.events.emit({
      organizationId,
      actorUserId,
      name: 'TalentSkillChanged',
      resourceType: 'talent_profile',
      resourceId: personId,
    });
    return this.getPerson(organizationId, personId);
  }

  async removeSkill(organizationId: string, actorUserId: string, personId: string, skillRowId: string, features: string[]) {
    this.assertFeature(features, FEATURE_KEYS.TALENT_SKILLS);
    await this.requirePerson(organizationId, personId);
    const existing = await this.prisma.talentSkill.findFirst({
      where: { id: skillRowId, talentProfileId: personId },
    });
    if (!existing) {
      throw notFound('Talent skill not found.');
    }
    await this.prisma.talentSkill.delete({ where: { id: skillRowId } });
    await this.events.emit({
      organizationId,
      actorUserId,
      name: 'TalentSkillChanged',
      resourceType: 'talent_profile',
      resourceId: personId,
    });
    return this.getPerson(organizationId, personId);
  }

  async addAssessment(
    organizationId: string,
    actorUserId: string,
    personId: string,
    skillRowId: string,
    features: string[],
    body: Record<string, unknown>,
  ) {
    this.assertFeature(features, FEATURE_KEYS.TALENT_ASSESSMENTS);
    await this.requirePerson(organizationId, personId);
    const skill = await this.prisma.talentSkill.findFirst({
      where: { id: skillRowId, talentProfileId: personId },
    });
    if (!skill) {
      throw notFound('Talent skill not found.');
    }
    await this.prisma.skillAssessment.create({
      data: {
        id: newId(),
        talentSkillId: skillRowId,
        selfScore: this.optionalScore(body.selfScore),
        managerScore: this.optionalScore(body.managerScore),
        formalScore: this.optionalScore(body.formalScore),
        finalScore: this.optionalScore(body.finalScore) ?? this.deriveFinal(body),
        notes: this.optionalString(body.notes) ?? null,
        createdBy: actorUserId,
      },
    });
    return this.getPerson(organizationId, personId);
  }

  async addCertification(organizationId: string, actorUserId: string, personId: string, body: Record<string, unknown>) {
    await this.requirePerson(organizationId, personId);
    await this.prisma.certification.create({
      data: {
        id: newId(),
        talentProfileId: personId,
        name: this.requiredString(body.name, 'name'),
        issuer: this.optionalString(body.issuer) ?? null,
        issuedAt: this.parseDate(body.issuedAt) ?? null,
        expiresAt: this.parseDate(body.expiresAt) ?? null,
        credentialUrl: this.optionalString(body.credentialUrl) ?? null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      },
    });
    return this.getPerson(organizationId, personId);
  }

  async archiveCertification(organizationId: string, actorUserId: string, personId: string, certificationId: string) {
    await this.requirePerson(organizationId, personId);
    const existing = await this.prisma.certification.findFirst({
      where: { id: certificationId, talentProfileId: personId, deletedAt: null },
    });
    if (!existing) {
      throw notFound('Certification not found.');
    }
    await this.prisma.certification.update({
      where: { id: certificationId },
      data: { deletedAt: new Date(), updatedBy: actorUserId },
    });
    return this.getPerson(organizationId, personId);
  }

  async addCareerGoal(
    organizationId: string,
    actorUserId: string,
    personId: string,
    features: string[],
    body: Record<string, unknown>,
  ) {
    this.assertFeature(features, FEATURE_KEYS.TALENT_CAREER);
    await this.requirePerson(organizationId, personId);
    await this.prisma.careerGoal.create({
      data: {
        id: newId(),
        talentProfileId: personId,
        title: this.requiredString(body.title, 'title'),
        description: this.optionalString(body.description) ?? null,
        targetDate: this.parseDate(body.targetDate) ?? null,
        status: this.optionalEnum(body.status, GOAL_STATUSES, 'status') ?? 'OPEN',
        notes: this.optionalString(body.notes) ?? null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      },
    });
    return this.getPerson(organizationId, personId);
  }

  async updateCareerGoal(
    organizationId: string,
    actorUserId: string,
    personId: string,
    goalId: string,
    features: string[],
    body: Record<string, unknown>,
  ) {
    this.assertFeature(features, FEATURE_KEYS.TALENT_CAREER);
    await this.requirePerson(organizationId, personId);
    const existing = await this.prisma.careerGoal.findFirst({
      where: { id: goalId, talentProfileId: personId },
    });
    if (!existing) {
      throw notFound('Career goal not found.');
    }
    await this.prisma.careerGoal.update({
      where: { id: goalId },
      data: {
        ...(body.title !== undefined ? { title: this.requiredString(body.title, 'title') } : {}),
        ...(body.description !== undefined ? { description: this.optionalString(body.description) ?? null } : {}),
        ...(body.targetDate !== undefined ? { targetDate: this.parseDate(body.targetDate) ?? null } : {}),
        ...(this.optionalEnum(body.status, GOAL_STATUSES, 'status')
          ? { status: this.optionalEnum(body.status, GOAL_STATUSES, 'status') }
          : {}),
        ...(body.notes !== undefined ? { notes: this.optionalString(body.notes) ?? null } : {}),
        updatedBy: actorUserId,
      },
    });
    return this.getPerson(organizationId, personId);
  }

  async addCareerEvent(
    organizationId: string,
    actorUserId: string,
    personId: string,
    features: string[],
    body: Record<string, unknown>,
  ) {
    this.assertFeature(features, FEATURE_KEYS.TALENT_CAREER);
    await this.requirePerson(organizationId, personId);
    const type = this.optionalEnum(body.type, EVENT_TYPES, 'type');
    if (!type) {
      throw validationError('type is required.');
    }
    await this.prisma.careerEvent.create({
      data: {
        id: newId(),
        talentProfileId: personId,
        type,
        title: this.requiredString(body.title, 'title'),
        occurredAt: this.parseDate(body.occurredAt) ?? new Date(),
        notes: this.optionalString(body.notes) ?? null,
        createdBy: actorUserId,
      },
    });
    return this.getPerson(organizationId, personId);
  }

  async matrix(organizationId: string, features: string[], query: { department?: string }): Promise<TalentMatrixRecord> {
    this.assertFeature(features, FEATURE_KEYS.TALENT_SKILLS);
    const people = await this.prisma.talentProfile.findMany({
      where: {
        organizationId,
        deletedAt: null,
        ...(query.department?.trim() ? { department: query.department.trim() } : {}),
      },
      include: {
        skills: {
          include: {
            skill: { select: { name: true } },
            assessments: { orderBy: { assessedAt: 'desc' as const }, take: 1 },
          },
        },
      },
      orderBy: { lastName: 'asc' },
    });
    const skillMap = new Map<string, string>();
    for (const person of people) {
      for (const item of person.skills) {
        skillMap.set(item.skillId, item.skill.name);
      }
    }
    const skills = [...skillMap.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return {
      skills,
      people: people.map((person) => ({
        id: person.id,
        name: `${person.firstName} ${person.lastName}`,
        department: person.department,
        status: person.status,
        skills: person.skills.map((item) => ({
          skillId: item.skillId,
          level: item.level,
          years: item.years,
          verified: item.verified,
          finalScore: item.assessments[0]?.finalScore ?? null,
        })),
      })),
    };
  }

  async listCycles(organizationId: string, features: string[]) {
    this.assertFeature(features, FEATURE_KEYS.TALENT_PERFORMANCE);
    const rows = await this.prisma.performanceCycle.findMany({
      where: { organizationId },
      include: { _count: { select: { reviews: true } } },
      orderBy: { periodStart: 'desc' },
    });
    return rows.map((row) => this.toCycle(row));
  }

  async getCycle(organizationId: string, id: string, features: string[]) {
    this.assertFeature(features, FEATURE_KEYS.TALENT_PERFORMANCE);
    const row = await this.prisma.performanceCycle.findFirst({
      where: { id, organizationId },
      include: {
        _count: { select: { reviews: true } },
        reviews: { include: { talent: true, cycle: true }, orderBy: { updatedAt: 'desc' } },
      },
    });
    if (!row) {
      throw notFound('Performance cycle not found.');
    }
    return {
      ...this.toCycle(row),
      reviews: row.reviews.map((review) => this.toReview(review)),
    };
  }

  async createCycle(organizationId: string, actorUserId: string, features: string[], body: Record<string, unknown>) {
    this.assertFeature(features, FEATURE_KEYS.TALENT_PERFORMANCE);
    const periodStart = this.parseDate(body.periodStart);
    const periodEnd = this.parseDate(body.periodEnd);
    if (!periodStart || !periodEnd) {
      throw validationError('periodStart and periodEnd are required.');
    }
    const row = await this.prisma.performanceCycle.create({
      data: {
        id: newId(),
        organizationId,
        name: this.requiredString(body.name, 'name'),
        periodStart,
        periodEnd,
        status: this.optionalEnum(body.status, CYCLE_STATUSES, 'status') ?? 'DRAFT',
        createdBy: actorUserId,
        updatedBy: actorUserId,
      },
      include: { _count: { select: { reviews: true } } },
    });
    return this.toCycle(row);
  }

  async updateCycle(
    organizationId: string,
    actorUserId: string,
    id: string,
    features: string[],
    body: Record<string, unknown>,
  ) {
    this.assertFeature(features, FEATURE_KEYS.TALENT_PERFORMANCE);
    await this.getCycle(organizationId, id, features);
    const row = await this.prisma.performanceCycle.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: this.requiredString(body.name, 'name') } : {}),
        ...(body.periodStart !== undefined ? { periodStart: this.parseDate(body.periodStart) } : {}),
        ...(body.periodEnd !== undefined ? { periodEnd: this.parseDate(body.periodEnd) } : {}),
        ...(this.optionalEnum(body.status, CYCLE_STATUSES, 'status')
          ? { status: this.optionalEnum(body.status, CYCLE_STATUSES, 'status') }
          : {}),
        updatedBy: actorUserId,
      },
      include: { _count: { select: { reviews: true } } },
    });
    return this.toCycle(row);
  }

  async upsertReview(
    organizationId: string,
    actorUserId: string,
    cycleId: string,
    features: string[],
    body: Record<string, unknown>,
  ) {
    this.assertFeature(features, FEATURE_KEYS.TALENT_PERFORMANCE);
    await this.getCycle(organizationId, cycleId, features);
    const talentProfileId = this.requiredString(body.talentProfileId, 'talentProfileId');
    await this.requirePerson(organizationId, talentProfileId);
    const existing = await this.prisma.performanceReview.findUnique({
      where: { cycleId_talentProfileId: { cycleId, talentProfileId } },
    });
    const data = {
      selfReview: this.optionalString(body.selfReview) ?? null,
      managerReview: this.optionalString(body.managerReview) ?? null,
      peerFeedback: this.optionalString(body.peerFeedback) ?? null,
      goals: this.optionalString(body.goals) ?? null,
      outcome: this.optionalString(body.outcome) ?? null,
      status: this.optionalEnum(body.status, REVIEW_STATUSES, 'status') ?? existing?.status ?? 'NOT_STARTED',
      updatedBy: actorUserId,
    };
    const row = existing
      ? await this.prisma.performanceReview.update({
          where: { id: existing.id },
          data,
          include: { talent: true, cycle: true },
        })
      : await this.prisma.performanceReview.create({
          data: {
            id: newId(),
            organizationId,
            cycleId,
            talentProfileId,
            ...data,
            createdBy: actorUserId,
          },
          include: { talent: true, cycle: true },
        });
    return this.toReview(row);
  }

  async updateReview(
    organizationId: string,
    actorUserId: string,
    id: string,
    features: string[],
    body: Record<string, unknown>,
  ) {
    this.assertFeature(features, FEATURE_KEYS.TALENT_PERFORMANCE);
    const existing = await this.prisma.performanceReview.findFirst({
      where: { id, organizationId },
    });
    if (!existing) {
      throw notFound('Performance review not found.');
    }
    const row = await this.prisma.performanceReview.update({
      where: { id },
      data: {
        ...(body.selfReview !== undefined ? { selfReview: this.optionalString(body.selfReview) ?? null } : {}),
        ...(body.managerReview !== undefined ? { managerReview: this.optionalString(body.managerReview) ?? null } : {}),
        ...(body.peerFeedback !== undefined ? { peerFeedback: this.optionalString(body.peerFeedback) ?? null } : {}),
        ...(body.goals !== undefined ? { goals: this.optionalString(body.goals) ?? null } : {}),
        ...(body.outcome !== undefined ? { outcome: this.optionalString(body.outcome) ?? null } : {}),
        ...(this.optionalEnum(body.status, REVIEW_STATUSES, 'status')
          ? { status: this.optionalEnum(body.status, REVIEW_STATUSES, 'status') }
          : {}),
        updatedBy: actorUserId,
      },
      include: { talent: true, cycle: true },
    });
    return this.toReview(row);
  }

  private async backfillMissingUsers(organizationId: string, actorUserId: string) {
    const missing = await this.prisma.talentProfile.findMany({
      where: { organizationId, deletedAt: null, userId: null },
      select: { id: true, email: true, firstName: true, lastName: true, status: true },
      take: 100,
    });
    for (const person of missing) {
      const userId = await this.ensurePersonUser(organizationId, actorUserId, person);
      if (userId) {
        await this.prisma.talentProfile.update({ where: { id: person.id }, data: { userId } });
      }
    }
  }

  private async ensurePersonUser(
    organizationId: string,
    actorUserId: string,
    person: { email: string; firstName: string; lastName: string; status?: string },
  ): Promise<string | null> {
    const email = person.email.toLowerCase();
    const name = `${person.firstName} ${person.lastName}`.trim() || email;
    const membershipStatus = person.status === 'TERMINATED' ? 'DISABLED' : 'ACTIVE';
    let user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, status: true },
    });
    if (!user) {
      user = await this.prisma.user.create({
        data: { id: newId(), email, name, status: 'ACTIVE' },
        select: { id: true, status: true },
      });
    }
    if (user.status === 'SUSPENDED' || user.status === 'DEACTIVATED') {
      return user.id;
    }
    let membership = await this.prisma.membership.findUnique({
      where: { organizationId_userId: { organizationId, userId: user.id } },
      select: { id: true, status: true },
    });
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
        select: { id: true, status: true },
      });
    } else if (membership.status !== membershipStatus) {
      await this.setPersonMembershipStatus(organizationId, actorUserId, user.id, membershipStatus);
    }
    const employee = await this.prisma.role.findFirst({
      where: { organizationId, key: ROLE_KEYS.EMPLOYEE },
      select: { id: true },
    });
    if (employee) {
      await this.prisma.membershipRole.createMany({
        data: [{ membershipId: membership.id, roleId: employee.id }],
        skipDuplicates: true,
      });
    }
    return user.id;
  }

  private async setPersonMembershipStatus(
    organizationId: string,
    actorUserId: string,
    userId: string,
    status: 'ACTIVE' | 'DISABLED',
  ) {
    const membership = await this.prisma.membership.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
      select: { id: true, status: true },
    });
    if (!membership || membership.status === status) {
      return;
    }
    await this.prisma.membership.update({
      where: { id: membership.id },
      data: { status, updatedBy: actorUserId },
    });
    if (status === 'DISABLED') {
      await this.prisma.session.updateMany({
        where: { userId, organizationId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  }

  private async requirePerson(organizationId: string, id: string) {
    const row = await this.prisma.talentProfile.findFirst({
      where: { id, organizationId, deletedAt: null },
    });
    if (!row) {
      throw notFound('Talent profile not found.');
    }
    return row;
  }

  private async assertUniqueEmail(organizationId: string, email: string, excludeId?: string) {
    const existing = await this.prisma.talentProfile.findFirst({
      where: {
        organizationId,
        deletedAt: null,
        OR: [{ email }, { personalEmail: email }],
        ...(excludeId ? { NOT: { id: excludeId } } : {}),
      },
    });
    if (existing) {
      throw conflict('A talent profile with this email already exists.');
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

  private assertFeature(features: string[], key: string) {
    if (!features.includes(key)) {
      throw featureNotEnabled(key);
    }
  }

  private parsePersonInput(body: Record<string, unknown>, viewerRoles?: string[]) {
    const includeCompensation = viewerRoles === undefined || canViewTalentCompensation(viewerRoles);
    return {
      ...(body.userId !== undefined ? { userId: this.optionalString(body.userId) ?? null } : {}),
      ...(body.jobTitle !== undefined ? { jobTitle: this.optionalString(body.jobTitle) ?? null } : {}),
      ...(body.seniority !== undefined ? { seniority: this.optionalString(body.seniority) ?? null } : {}),
      ...(body.department !== undefined ? { department: this.optionalString(body.department) ?? null } : {}),
      ...(body.managerUserId !== undefined ? { managerUserId: this.optionalString(body.managerUserId) ?? null } : {}),
      ...(body.location !== undefined ? { location: this.optionalString(body.location) ?? null } : {}),
      ...(body.country !== undefined
        ? { country: normalizeCountryCode(this.optionalString(body.country)) }
        : {}),
      ...(body.region !== undefined ? { region: this.optionalString(body.region) ?? null } : {}),
      ...(body.timezone !== undefined ? { timezone: this.optionalString(body.timezone) ?? null } : {}),
      ...(this.optionalEnum(body.employmentType, EMPLOYMENT, 'employmentType')
        ? { employmentType: this.optionalEnum(body.employmentType, EMPLOYMENT, 'employmentType') }
        : {}),
      ...(body.hireDate !== undefined ? { hireDate: this.parseDate(body.hireDate) ?? null } : {}),
      ...(this.optionalEnum(body.status, STATUSES, 'status')
        ? { status: this.optionalEnum(body.status, STATUSES, 'status') }
        : {}),
      ...(body.monthlyHoursCapacity !== undefined
        ? {
            monthlyHoursCapacity: Math.max(
              1,
              Math.min(744, Math.round(Number(body.monthlyHoursCapacity) || 160)),
            ),
          }
        : {}),
      ...(body.hoursPerWorkday !== undefined
        ? {
            hoursPerWorkday: Math.max(
              1,
              Math.min(24, Math.round(Number(body.hoursPerWorkday) || 8)),
            ),
          }
        : {}),
      ...(includeCompensation && body.clientBillRate !== undefined
        ? {
            clientBillRate:
              body.clientBillRate === '' || body.clientBillRate === null
                ? null
                : Number(body.clientBillRate),
          }
        : {}),
      ...(includeCompensation && body.currency !== undefined
        ? { currency: (this.optionalString(body.currency) ?? 'USD').toUpperCase().slice(0, 6) }
        : {}),
      ...(includeCompensation && body.salaryAmount !== undefined
        ? {
            salaryAmount:
              body.salaryAmount === '' || body.salaryAmount === null
                ? null
                : Number(body.salaryAmount),
          }
        : {}),
      ...(includeCompensation && this.optionalEnum(body.salaryPeriod, SALARY_PERIODS, 'salaryPeriod')
        ? { salaryPeriod: this.optionalEnum(body.salaryPeriod, SALARY_PERIODS, 'salaryPeriod') }
        : {}),
      ...(body.notes !== undefined ? { notes: this.optionalString(body.notes) ?? null } : {}),
      ...(body.holidayCalendarId !== undefined
        ? { holidayCalendarId: this.optionalString(body.holidayCalendarId) ?? null }
        : {}),
      ...(body.timesheetCopyLastWeek !== undefined ? { timesheetCopyLastWeek: body.timesheetCopyLastWeek === true } : {}),
      ...(body.personalEmail !== undefined
        ? { personalEmail: this.optionalString(body.personalEmail)?.toLowerCase() ?? null }
        : {}),
    };
  }

  private toList(row: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    personalEmail: string | null;
    jobTitle: string | null;
    department: string | null;
    status: string;
    employmentType: string;
    hireDate: Date | null;
    updatedAt: Date;
  }): TalentListItem {
    return {
      id: row.id,
      firstName: row.firstName,
      lastName: row.lastName,
      email: row.email,
      personalEmail: row.personalEmail,
      jobTitle: row.jobTitle,
      department: row.department,
      status: row.status,
      employmentType: row.employmentType,
      hireDate: this.isoDate(row.hireDate),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toPerson(row: {
    id: string;
    userId: string | null;
    candidateId: string | null;
    placementId: string | null;
    firstName: string;
    lastName: string;
    email: string;
    personalEmail: string | null;
    jobTitle: string | null;
    seniority: string | null;
    department: string | null;
    managerUserId: string | null;
    location: string | null;
    country: string | null;
    region: string | null;
    timezone: string | null;
    employmentType: string;
    hireDate: Date | null;
    status: string;
    monthlyHoursCapacity: number;
    hoursPerWorkday: number;
    clientBillRate: { toNumber(): number } | number | null;
    currency: string;
    salaryAmount: { toNumber(): number } | number | null;
    salaryPeriod: string;
    notes: string | null;
    holidayCalendarId: string | null;
    timesheetCopyLastWeek: boolean;
    updatedAt: Date;
    skills: Array<{
      id: string;
      skillId: string;
      level: string;
      years: number | null;
      verified: boolean;
      verifierUserId: string | null;
      lastUsed: Date | null;
      skill: { name: string };
      assessments: Array<{
        id: string;
        talentSkillId: string;
        selfScore: number | null;
        managerScore: number | null;
        formalScore: number | null;
        finalScore: number | null;
        notes: string | null;
        assessedAt: Date;
      }>;
    }>;
    certifications: Array<{
      id: string;
      name: string;
      issuer: string | null;
      issuedAt: Date | null;
      expiresAt: Date | null;
      credentialUrl: string | null;
    }>;
    careerGoals: Array<{
      id: string;
      title: string;
      description: string | null;
      targetDate: Date | null;
      status: string;
      notes: string | null;
    }>;
    careerEvents: Array<{
      id: string;
      type: string;
      title: string;
      occurredAt: Date;
      notes: string | null;
    }>;
    reviews: Array<{
      id: string;
      cycleId: string;
      talentProfileId: string;
      selfReview: string | null;
      managerReview: string | null;
      peerFeedback: string | null;
      goals: string | null;
      outcome: string | null;
      status: string;
      updatedAt: Date;
      cycle: { name: string };
      talent: { firstName: string; lastName: string };
    }>;
    allocations: Array<{
      id: string;
      talentProfileId: string;
      requestId: string | null;
      projectId: string | null;
      startDate: Date;
      endDate: Date | null;
      percent: number;
      billingRate: number | null;
      costRate: number | null;
      status: string;
      overrideOverlap: boolean;
      updatedAt: Date;
      request: { title: string } | null;
      project: { name: string } | null;
    }>;
  }): TalentRecord {
    return {
      ...this.toList(row),
      userId: row.userId,
      candidateId: row.candidateId,
      placementId: row.placementId,
      seniority: row.seniority,
      managerUserId: row.managerUserId,
      location: row.location,
      country: row.country,
      region: row.region,
      timezone: row.timezone,
      monthlyHoursCapacity: row.monthlyHoursCapacity,
      hoursPerWorkday: row.hoursPerWorkday,
      clientBillRate:
        row.clientBillRate === null
          ? null
          : typeof row.clientBillRate === 'number'
            ? row.clientBillRate
            : row.clientBillRate.toNumber(),
      currency: row.currency,
      salaryAmount:
        row.salaryAmount === null
          ? null
          : typeof row.salaryAmount === 'number'
            ? row.salaryAmount
            : row.salaryAmount.toNumber(),
      salaryPeriod: (row.salaryPeriod as 'MONTHLY' | 'HOURLY' | 'WEEKLY') || 'MONTHLY',
      notes: row.notes,
      holidayCalendarId: row.holidayCalendarId,
      timesheetCopyLastWeek: row.timesheetCopyLastWeek,
      skills: row.skills.map((item) => this.toSkill(item)),
      certifications: row.certifications.map((item) => this.toCert(item)),
      careerGoals: row.careerGoals.map((item) => this.toGoal(item)),
      careerEvents: row.careerEvents.map((item) => this.toEvent(item)),
      reviews: row.reviews.map((item) => this.toReview(item)),
      allocations: row.allocations.map((item) => this.toAllocation(row, item)),
    };
  }

  private maskCompensation(record: TalentRecord, viewerRoles?: string[]): TalentRecord {
    if (viewerRoles === undefined || canViewTalentCompensation(viewerRoles)) {
      return record;
    }
    return {
      ...record,
      salaryAmount: null,
      clientBillRate: null,
      allocations: record.allocations.map((row) => ({ ...row, billingRate: null, costRate: null })),
    };
  }

  private toAllocation(
    person: { id: string; firstName: string; lastName: string },
    row: {
      id: string;
      talentProfileId: string;
      requestId: string | null;
      projectId: string | null;
      startDate: Date;
      endDate: Date | null;
      percent: number;
      billingRate: number | null;
      costRate: number | null;
      status: string;
      overrideOverlap: boolean;
      updatedAt: Date;
      request: { title: string } | null;
      project: { name: string } | null;
    },
  ): AllocationRecord {
    const talentName = `${person.firstName} ${person.lastName}`.trim() || 'Unknown';
    return {
      id: row.id,
      talentProfileId: row.talentProfileId,
      talentName,
      requestId: row.requestId,
      requestTitle: row.request?.title ?? null,
      projectId: row.projectId,
      projectName: row.project?.name ?? null,
      startDate: this.isoDate(row.startDate) ?? '',
      endDate: this.isoDate(row.endDate),
      percent: row.percent,
      billingRate: row.billingRate,
      costRate: row.costRate,
      status: row.status,
      overrideOverlap: row.overrideOverlap,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toSkill(row: {
    id: string;
    skillId: string;
    level: string;
    years: number | null;
    verified: boolean;
    verifierUserId: string | null;
    lastUsed: Date | null;
    skill: { name: string };
    assessments: Array<{
      id: string;
      talentSkillId: string;
      selfScore: number | null;
      managerScore: number | null;
      formalScore: number | null;
      finalScore: number | null;
      notes: string | null;
      assessedAt: Date;
    }>;
  }): TalentSkillRecord {
    return {
      id: row.id,
      skillId: row.skillId,
      name: row.skill.name,
      level: row.level,
      years: row.years,
      verified: row.verified,
      verifierUserId: row.verifierUserId,
      lastUsed: this.isoDate(row.lastUsed),
      latestAssessment: row.assessments[0] ? this.toAssessment(row.assessments[0]) : null,
    };
  }

  private toAssessment(row: {
    id: string;
    talentSkillId: string;
    selfScore: number | null;
    managerScore: number | null;
    formalScore: number | null;
    finalScore: number | null;
    notes: string | null;
    assessedAt: Date;
  }): SkillAssessmentRecord {
    return {
      id: row.id,
      talentSkillId: row.talentSkillId,
      selfScore: row.selfScore,
      managerScore: row.managerScore,
      formalScore: row.formalScore,
      finalScore: row.finalScore,
      notes: row.notes,
      assessedAt: row.assessedAt.toISOString(),
    };
  }

  private toCert(row: {
    id: string;
    name: string;
    issuer: string | null;
    issuedAt: Date | null;
    expiresAt: Date | null;
    credentialUrl: string | null;
  }): CertificationRecord {
    return {
      id: row.id,
      name: row.name,
      issuer: row.issuer,
      issuedAt: this.isoDate(row.issuedAt),
      expiresAt: this.isoDate(row.expiresAt),
      credentialUrl: row.credentialUrl,
    };
  }

  private toGoal(row: {
    id: string;
    title: string;
    description: string | null;
    targetDate: Date | null;
    status: string;
    notes: string | null;
  }): CareerGoalRecord {
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      targetDate: this.isoDate(row.targetDate),
      status: row.status,
      notes: row.notes,
    };
  }

  private toEvent(row: {
    id: string;
    type: string;
    title: string;
    occurredAt: Date;
    notes: string | null;
  }): CareerEventRecord {
    return {
      id: row.id,
      type: row.type,
      title: row.title,
      occurredAt: this.isoDate(row.occurredAt) ?? row.occurredAt.toISOString().slice(0, 10),
      notes: row.notes,
    };
  }

  private toCycle(row: {
    id: string;
    name: string;
    periodStart: Date;
    periodEnd: Date;
    status: string;
    updatedAt: Date;
    _count: { reviews: number };
  }): PerformanceCycleRecord {
    return {
      id: row.id,
      name: row.name,
      periodStart: this.isoDate(row.periodStart) ?? '',
      periodEnd: this.isoDate(row.periodEnd) ?? '',
      status: row.status,
      reviewCount: row._count.reviews,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toReview(row: {
    id: string;
    cycleId: string;
    talentProfileId: string;
    selfReview: string | null;
    managerReview: string | null;
    peerFeedback: string | null;
    goals: string | null;
    outcome: string | null;
    status: string;
    updatedAt: Date;
    cycle: { name: string };
    talent: { firstName: string; lastName: string };
  }): PerformanceReviewRecord {
    return {
      id: row.id,
      cycleId: row.cycleId,
      cycleName: row.cycle.name,
      talentProfileId: row.talentProfileId,
      talentName: `${row.talent.firstName} ${row.talent.lastName}`,
      selfReview: row.selfReview,
      managerReview: row.managerReview,
      peerFeedback: row.peerFeedback,
      goals: row.goals,
      outcome: row.outcome,
      status: row.status,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private deriveFinal(body: Record<string, unknown>) {
    return this.optionalScore(body.formalScore) ?? this.optionalScore(body.managerScore) ?? this.optionalScore(body.selfScore) ?? null;
  }

  private requireEmail(value: unknown) {
    const email = this.requiredString(value, 'email').toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw validationError('A valid email is required.');
    }
    return email;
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

  private optionalScore(value: unknown) {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 5) {
      throw validationError('Scores must be integers from 1 to 5.');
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
