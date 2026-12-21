import { Inject, Injectable } from '@nestjs/common';
import {
  FEATURE_KEYS,
  MODULE_KEYS,
  PERMISSIONS,
  type AllocationRecord,
  type AvailabilityRecord,
  type BenchRecord,
  type StaffingForecastBucket,
  type StaffingMatchRecord,
  type StaffingRequestListItem,
  type StaffingRequestRecord,
  type StaffingRequirementRecord,
  type StaffingSnapshot,
} from '@qrew/types';
import { conflict, featureNotEnabled, forbidden, moduleNotEnabled, notFound, validationError } from '../../common/app.exception.js';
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

const AVAIL = ['AVAILABLE', 'PARTIAL', 'ALLOCATED', 'BENCH', 'UNAVAILABLE'] as const;
const REQUEST_STATUSES = ['OPEN', 'FULFILLED', 'CANCELLED'] as const;
const SOURCES = ['MANUAL', 'OPPORTUNITY', 'JOB', 'PROJECT'] as const;
const PRIORITIES = ['REQUIRED', 'PREFERRED'] as const;
const LEVELS = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT'] as const;
const ALLOC_STATUSES = ['ACTIVE', 'ENDED'] as const;
const LEVEL_RANK: Record<string, number> = { BEGINNER: 1, INTERMEDIATE: 2, ADVANCED: 3, EXPERT: 4 };

const requestInclude = {
  requirements: { include: { skill: true } },
  allocations: { include: { talent: true, request: true } },
};

@Injectable()
export class StaffingService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(DomainEventService) private readonly events: DomainEventService,
  ) {}

  async snapshot(organizationId: string): Promise<StaffingSnapshot> {
    const [openRequests, activeAllocations, benchCount, availableCount] = await this.prisma.$transaction([
      this.prisma.staffingRequest.count({ where: { organizationId, deletedAt: null, status: 'OPEN' } }),
      this.prisma.allocation.count({ where: { organizationId, status: 'ACTIVE' } }),
      this.prisma.talentAvailability.count({ where: { organizationId, status: 'BENCH' } }),
      this.prisma.talentAvailability.count({ where: { organizationId, status: 'AVAILABLE' } }),
    ]);
    return { openRequests, activeAllocations, benchCount, availableCount };
  }

  async listRequests(
    organizationId: string,
    query: Record<string, string | undefined>,
  ) {
    const list = parseListQuery(query);
    const status = this.optionalEnum(query.status, REQUEST_STATUSES, 'status');
    const extras = columnClauses(list.columns, {
      title: (value) => ({ title: insensitiveContains(value) }),
      status: (value) =>
        REQUEST_STATUSES.includes(value as (typeof REQUEST_STATUSES)[number]) ? { status: value } : null,
      start: (value) => ({ startDate: { gte: new Date(value) } }),
    });
    const where = {
      organizationId,
      deletedAt: null,
      ...(status ? { status } : {}),
      ...(query.q?.trim() ? { title: { contains: query.q.trim(), mode: 'insensitive' as const } } : {}),
      ...(extras.length > 0 ? { AND: extras } : {}),
    };
    const orderBy =
      list.sort === 'start' && list.order
        ? { startDate: list.order }
        : orderByField(list.sort, list.order, ['title', 'status', 'updatedAt'], { updatedAt: 'desc' });
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.staffingRequest.count({ where }),
      this.prisma.staffingRequest.findMany({
        where,
        orderBy,
        skip: list.skip,
        take: list.pageSize,
      }),
    ]);
    return {
      data: rows.map((row) => this.toRequestList(row)),
      pagination: paginationMeta(list.page, list.pageSize, total),
    };
  }

  async getRequest(organizationId: string, id: string, modules: string[]): Promise<StaffingRequestRecord> {
    const row = await this.prisma.staffingRequest.findFirst({
      where: { id, organizationId, deletedAt: null },
      include: requestInclude,
    });
    if (!row) {
      throw notFound('Staffing request not found.');
    }
    return this.toRequest(row, modules);
  }

  async createRequest(organizationId: string, actorUserId: string, body: Record<string, unknown>, modules: string[]) {
    const row = await this.prisma.staffingRequest.create({
      data: {
        id: newId(),
        organizationId,
        title: this.requiredString(body.title, 'title'),
        ...this.parseRequestInput(body),
        createdBy: actorUserId,
        updatedBy: actorUserId,
      },
      include: requestInclude,
    });
    await this.events.emit({
      organizationId,
      actorUserId,
      name: 'StaffingRequestCreated',
      resourceType: 'staffing_request',
      resourceId: row.id,
    });
    return this.toRequest(row, modules);
  }

  async updateRequest(
    organizationId: string,
    actorUserId: string,
    id: string,
    body: Record<string, unknown>,
    modules: string[],
  ) {
    await this.getRequest(organizationId, id, modules);
    const row = await this.prisma.staffingRequest.update({
      where: { id },
      data: {
        ...(body.title !== undefined ? { title: this.requiredString(body.title, 'title') } : {}),
        ...this.parseRequestInput(body),
        updatedBy: actorUserId,
      },
      include: requestInclude,
    });
    return this.toRequest(row, modules);
  }

  async addRequirement(organizationId: string, actorUserId: string, requestId: string, body: Record<string, unknown>, modules: string[]) {
    await this.getRequest(organizationId, requestId, modules);
    const skill = await this.ensureSkill(organizationId, this.requiredString(body.name, 'name'));
    try {
      await this.prisma.staffingRequirement.create({
        data: {
          id: newId(),
          requestId,
          skillId: skill.id,
          priority: this.optionalEnum(body.priority, PRIORITIES, 'priority') ?? 'REQUIRED',
          minLevel: this.optionalEnum(body.minLevel, LEVELS, 'minLevel') ?? null,
          minYears: this.optionalInt(body.minYears),
          weight: this.optionalInt(body.weight) ?? 10,
        },
      });
    } catch {
      throw conflict('This skill is already on the request.');
    }
    await this.prisma.staffingRequest.update({ where: { id: requestId }, data: { updatedBy: actorUserId } });
    return this.getRequest(organizationId, requestId, modules);
  }

  async removeRequirement(organizationId: string, requestId: string, requirementId: string, modules: string[]) {
    await this.getRequest(organizationId, requestId, modules);
    const row = await this.prisma.staffingRequirement.findFirst({ where: { id: requirementId, requestId } });
    if (!row) {
      throw notFound('Requirement not found.');
    }
    await this.prisma.staffingRequirement.delete({ where: { id: requirementId } });
    return this.getRequest(organizationId, requestId, modules);
  }

  async listAllocations(
    organizationId: string,
    modules: string[],
    query: Record<string, string | undefined>,
  ) {
    const list = parseListQuery(query);
    const status = this.optionalEnum(query.status, ALLOC_STATUSES, 'status');
    const q = query.q?.trim();
    const extras = columnClauses(list.columns, {
      person: (value) => ({
        OR: [
          { talent: { firstName: insensitiveContains(value) } },
          { talent: { lastName: insensitiveContains(value) } },
        ],
      }),
      request: (value) => ({ request: { title: insensitiveContains(value) } }),
      percent: (value) => {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? { percent: parsed } : null;
      },
      status: (value) =>
        ALLOC_STATUSES.includes(value as (typeof ALLOC_STATUSES)[number]) ? { status: value } : null,
    });
    const where = {
      organizationId,
      ...(query.talentProfileId ? { talentProfileId: query.talentProfileId } : {}),
      ...(query.requestId ? { requestId: query.requestId } : {}),
      ...(query.projectId ? { projectId: query.projectId } : {}),
      ...(status ? { status } : {}),
      ...(q
        ? {
            OR: [
              { talent: { firstName: { contains: q, mode: 'insensitive' as const } } },
              { talent: { lastName: { contains: q, mode: 'insensitive' as const } } },
              { talent: { email: { contains: q, mode: 'insensitive' as const } } },
              { request: { title: { contains: q, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
      ...(extras.length > 0 ? { AND: extras } : {}),
    };
    const orderBy =
      list.sort === 'person' && list.order
        ? { talent: { lastName: list.order } }
        : list.sort === 'request' && list.order
          ? { request: { title: list.order } }
          : list.sort === 'percent' && list.order
            ? { percent: list.order }
            : orderByField(list.sort, list.order, ['status', 'startDate'], { startDate: 'desc' });
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.allocation.count({ where }),
      this.prisma.allocation.findMany({
        where,
        include: { talent: true, request: true, project: { select: { name: true } } },
        orderBy,
        skip: list.skip,
        take: list.pageSize,
      }),
    ]);
    return {
      data: rows.map((row) => this.toAllocation(row, modules)),
      pagination: paginationMeta(list.page, list.pageSize, total),
    };
  }

  async createAllocation(
    organizationId: string,
    actorUserId: string,
    permissions: string[],
    modules: string[],
    body: Record<string, unknown>,
  ) {
    if (!modules.includes(MODULE_KEYS.TALENT)) {
      throw moduleNotEnabled(MODULE_KEYS.TALENT);
    }
    const talentProfileId = this.requiredString(body.talentProfileId, 'talentProfileId');
    const talent = await this.prisma.talentProfile.findFirst({
      where: { id: talentProfileId, organizationId, deletedAt: null },
    });
    if (!talent) {
      throw notFound('Talent profile not found.');
    }
    const startDate = this.requireDate(body.startDate, 'startDate');
    const endDate = this.parseDate(body.endDate);
    const percent = this.optionalInt(body.percent) ?? 100;
    if (percent < 1 || percent > 100) {
      throw validationError('percent must be between 1 and 100.');
    }
    const requestId = this.optionalString(body.requestId);
    if (requestId) {
      await this.getRequest(organizationId, requestId, modules);
    }
    const projectId = this.optionalString(body.projectId);
    if (projectId) {
      if (!modules.includes(MODULE_KEYS.DELIVERY)) {
        throw moduleNotEnabled(MODULE_KEYS.DELIVERY);
      }
      const project = await this.prisma.deliveryProject.findFirst({
        where: { id: projectId, organizationId, deletedAt: null },
      });
      if (!project) {
        throw notFound('Delivery project not found.');
      }
    }
    const override = Boolean(body.overrideOverlap);
    if (override && !permissions.includes(PERMISSIONS.STAFFING_OVERRIDE)) {
      throw forbidden('Overlap override is restricted.');
    }
    await this.assertCapacity(organizationId, talentProfileId, startDate, endDate, percent, override);
    this.assertFinanceRates(body, modules);
    const row = await this.prisma.allocation.create({
      data: {
        id: newId(),
        organizationId,
        talentProfileId,
        requestId,
        projectId: projectId ?? null,
        startDate,
        endDate,
        percent,
        billingRate: modules.includes(MODULE_KEYS.FINANCE) ? this.optionalInt(body.billingRate) : null,
        costRate: modules.includes(MODULE_KEYS.FINANCE) ? this.optionalInt(body.costRate) : null,
        overrideOverlap: override,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      },
      include: { talent: true, request: true, project: { select: { name: true } } },
    });
    await this.reconcileAvailability(organizationId, actorUserId, talentProfileId);
    await this.events.emit({
      organizationId,
      actorUserId,
      name: 'AllocationCreated',
      resourceType: 'allocation',
      resourceId: row.id,
    });
    return this.toAllocation(row, modules);
  }

  async updateAllocation(
    organizationId: string,
    actorUserId: string,
    id: string,
    permissions: string[],
    modules: string[],
    body: Record<string, unknown>,
  ) {
    const existing = await this.prisma.allocation.findFirst({
      where: { id, organizationId },
      include: { talent: true, request: true, project: { select: { name: true } } },
    });
    if (!existing) {
      throw notFound('Allocation not found.');
    }
    const startDate = body.startDate !== undefined ? this.requireDate(body.startDate, 'startDate') : existing.startDate;
    const endDate = body.endDate !== undefined ? this.parseDate(body.endDate) : existing.endDate;
    const percent = body.percent !== undefined ? this.optionalInt(body.percent) ?? existing.percent : existing.percent;
    const override = body.overrideOverlap !== undefined ? Boolean(body.overrideOverlap) : existing.overrideOverlap;
    if (override && !permissions.includes(PERMISSIONS.STAFFING_OVERRIDE)) {
      throw forbidden('Overlap override is restricted.');
    }
    if (percent < 1 || percent > 100) {
      throw validationError('percent must be between 1 and 100.');
    }
    const status = this.optionalEnum(body.status, ALLOC_STATUSES, 'status') ?? existing.status;
    if (status === 'ACTIVE') {
      await this.assertCapacity(organizationId, existing.talentProfileId, startDate, endDate, percent, override, existing.id);
    }
    this.assertFinanceRates(body, modules);
    const row = await this.prisma.allocation.update({
      where: { id },
      data: {
        startDate,
        endDate,
        percent,
        status,
        overrideOverlap: override,
        ...(modules.includes(MODULE_KEYS.FINANCE) && body.billingRate !== undefined
          ? { billingRate: this.optionalInt(body.billingRate) }
          : {}),
        ...(modules.includes(MODULE_KEYS.FINANCE) && body.costRate !== undefined
          ? { costRate: this.optionalInt(body.costRate) }
          : {}),
        updatedBy: actorUserId,
      },
      include: { talent: true, request: true, project: { select: { name: true } } },
    });
    await this.reconcileAvailability(organizationId, actorUserId, existing.talentProfileId);
    await this.events.emit({
      organizationId,
      actorUserId,
      name: 'AllocationChanged',
      resourceType: 'allocation',
      resourceId: row.id,
    });
    return this.toAllocation(row, modules);
  }

  async getAvailability(organizationId: string, talentProfileId: string): Promise<AvailabilityRecord> {
    const talent = await this.prisma.talentProfile.findFirst({
      where: { id: talentProfileId, organizationId, deletedAt: null },
    });
    if (!talent) {
      throw notFound('Talent profile not found.');
    }
    const row = await this.ensureAvailability(organizationId, talentProfileId);
    return this.toAvailability(row, talent);
  }

  async updateAvailability(
    organizationId: string,
    actorUserId: string,
    talentProfileId: string,
    body: Record<string, unknown>,
  ) {
    await this.getAvailability(organizationId, talentProfileId);
    const status = this.optionalEnum(body.status, AVAIL, 'status');
    const row = await this.prisma.talentAvailability.update({
      where: { talentProfileId },
      data: {
        ...(status ? { status } : {}),
        ...(body.availableFrom !== undefined ? { availableFrom: this.parseDate(body.availableFrom) } : {}),
        ...(body.availablePercent !== undefined
          ? { availablePercent: this.clampPercent(this.optionalInt(body.availablePercent) ?? 100) }
          : {}),
        ...(body.notes !== undefined ? { notes: this.optionalString(body.notes) } : {}),
        ...(status === 'BENCH' ? { benchStartedAt: new Date() } : {}),
        ...(status && status !== 'BENCH' ? { benchStartedAt: null } : {}),
        updatedBy: actorUserId,
      },
      include: { talent: true },
    });
    await this.events.emit({
      organizationId,
      actorUserId,
      name: 'TalentAvailabilityChanged',
      resourceType: 'talent_availability',
      resourceId: talentProfileId,
    });
    return this.toAvailability(row, row.talent);
  }

  async matches(organizationId: string, requestId: string, features: string[]): Promise<StaffingMatchRecord[]> {
    if (!features.includes(FEATURE_KEYS.STAFFING_MATCHING)) {
      throw featureNotEnabled(FEATURE_KEYS.STAFFING_MATCHING);
    }
    const request = await this.prisma.staffingRequest.findFirst({
      where: { id: requestId, organizationId, deletedAt: null },
      include: { requirements: { include: { skill: true } } },
    });
    if (!request) {
      throw notFound('Staffing request not found.');
    }
    const people = await this.prisma.talentProfile.findMany({
      where: { organizationId, deletedAt: null, status: { not: 'TERMINATED' } },
      include: { skills: { include: { skill: true } }, availability: true },
    });
    const ai = features.includes(FEATURE_KEYS.STAFFING_AI_RECOMMENDATIONS)
      ? { available: false, reason: 'AI recommendations require the AI module and gateway; deterministic matching is used instead.' }
      : null;
    return people
      .map((person) => this.scorePerson(request, person, ai))
      .sort((left, right) => right.totalScore - left.totalScore);
  }

  async bench(organizationId: string, modules: string[], features: string[]): Promise<BenchRecord[]> {
    if (!features.includes(FEATURE_KEYS.STAFFING_BENCH)) {
      throw featureNotEnabled(FEATURE_KEYS.STAFFING_BENCH);
    }
    const rows = await this.prisma.talentAvailability.findMany({
      where: { organizationId, status: { in: ['BENCH', 'AVAILABLE', 'PARTIAL'] } },
      include: {
        talent: { include: { skills: { include: { skill: true } }, allocations: { where: { status: 'ACTIVE' } } } },
      },
    });
    const finance = modules.includes(MODULE_KEYS.FINANCE);
    return rows
      .filter((row) => !row.talent.deletedAt)
      .map((row) => ({
        talentProfileId: row.talentProfileId,
        talentName: `${row.talent.firstName} ${row.talent.lastName}`,
        department: row.talent.department,
        jobTitle: row.talent.jobTitle,
        daysOnBench:
          row.status === 'BENCH' && row.benchStartedAt
            ? Math.max(0, Math.round((Date.now() - row.benchStartedAt.getTime()) / 86_400_000))
            : null,
        availableFrom: this.isoDate(row.availableFrom),
        availablePercent: row.availablePercent,
        skills: row.talent.skills.map((item) => item.skill.name),
        costRate: finance
          ? row.talent.allocations.find((item) => item.costRate != null)?.costRate ?? null
          : null,
      }));
  }

  async forecast(organizationId: string, features: string[]): Promise<StaffingForecastBucket[]> {
    if (!features.includes(FEATURE_KEYS.STAFFING_FORECAST)) {
      throw featureNotEnabled(FEATURE_KEYS.STAFFING_FORECAST);
    }
    const start = startOfWeek(new Date());
    const people = await this.prisma.talentProfile.count({
      where: { organizationId, deletedAt: null, status: { in: ['ACTIVE', 'BENCH'] } },
    });
    const requests = await this.prisma.staffingRequest.findMany({
      where: { organizationId, deletedAt: null, status: 'OPEN' },
    });
    const allocations = await this.prisma.allocation.findMany({
      where: { organizationId, status: 'ACTIVE' },
    });
    return Array.from({ length: 8 }, (_, index) => {
      const periodStart = new Date(start);
      periodStart.setDate(periodStart.getDate() + index * 7);
      const periodEnd = new Date(periodStart);
      periodEnd.setDate(periodEnd.getDate() + 6);
      const demandFte = requests.reduce((sum, request) => {
        if (!overlaps(request.startDate, request.endDate, periodStart, periodEnd)) {
          return sum;
        }
        return sum + (request.roleCount * request.allocationPercent) / 100;
      }, 0);
      const allocatedFte = allocations.reduce((sum, allocation) => {
        if (!overlaps(allocation.startDate, allocation.endDate, periodStart, periodEnd)) {
          return sum;
        }
        return sum + allocation.percent / 100;
      }, 0);
      return {
        period: this.isoDate(periodStart) ?? '',
        demandFte: round1(demandFte),
        allocatedFte: round1(allocatedFte),
        availableFte: round1(Math.max(0, people - allocatedFte)),
      };
    });
  }

  private scorePerson(
    request: {
      seniority: string | null;
      timezone: string | null;
      englishLevel: string | null;
      requirements: Array<{
        skillId: string;
        priority: string;
        minLevel: string | null;
        minYears: number | null;
        weight: number;
        skill: { name: string };
      }>;
    },
    person: {
      id: string;
      firstName: string;
      lastName: string;
      status: string;
      seniority: string | null;
      timezone: string | null;
      skills: Array<{ skillId: string; level: string; years: number | null; skill: { name: string } }>;
      availability: { status: string; availablePercent: number } | null;
    },
    ai: StaffingMatchRecord['ai'],
  ): StaffingMatchRecord {
    const required = request.requirements.filter((item) => item.priority === 'REQUIRED');
    const preferred = request.requirements.filter((item) => item.priority === 'PREFERRED');
    const skillById = new Map(person.skills.map((item) => [item.skillId, item]));
    const requiredScore = this.skillGroupScore(required, skillById);
    const preferredScore = preferred.length ? this.skillGroupScore(preferred, skillById) : 50;
    const availabilityStatus = person.availability?.status ?? 'AVAILABLE';
    const availabilityScore =
      availabilityStatus === 'AVAILABLE'
        ? 100
        : availabilityStatus === 'BENCH'
          ? 90
          : availabilityStatus === 'PARTIAL'
            ? person.availability?.availablePercent ?? 50
            : availabilityStatus === 'ALLOCATED'
              ? 20
              : 0;
    const seniorityScore = this.textMatch(request.seniority, person.seniority);
    const timezoneScore = this.textMatch(request.timezone, person.timezone);
    const englishScore = request.englishLevel ? 50 : 50;
    const components = [
      {
        key: 'required_skills',
        label: 'Required skills',
        score: requiredScore,
        weight: 40,
        reason: required.length
          ? `${required.filter((item) => skillById.has(item.skillId)).length}/${required.length} required skills present`
          : 'No required skills on the request',
      },
      {
        key: 'preferred_skills',
        label: 'Preferred skills',
        score: preferredScore,
        weight: 15,
        reason: preferred.length
          ? `${preferred.filter((item) => skillById.has(item.skillId)).length}/${preferred.length} preferred skills present`
          : 'No preferred skills on the request',
      },
      {
        key: 'seniority',
        label: 'Seniority',
        score: seniorityScore,
        weight: 10,
        reason: request.seniority
          ? person.seniority?.toLowerCase() === request.seniority.toLowerCase()
            ? 'Seniority matches'
            : 'Seniority differs or is missing'
          : 'Request has no seniority filter',
      },
      {
        key: 'availability',
        label: 'Availability',
        score: availabilityScore,
        weight: 20,
        reason: `Availability is ${availabilityStatus}`,
      },
      {
        key: 'timezone',
        label: 'Timezone',
        score: timezoneScore,
        weight: 8,
        reason: request.timezone
          ? person.timezone === request.timezone
            ? 'Timezone matches'
            : 'Timezone differs or is missing'
          : 'Request has no timezone filter',
      },
      {
        key: 'english',
        label: 'English',
        score: englishScore,
        weight: 7,
        reason: 'English is not stored on TalentProfile; scored neutrally',
      },
    ];
    const weightSum = components.reduce((sum, item) => sum + item.weight, 0);
    const totalScore = Math.round(components.reduce((sum, item) => sum + item.score * item.weight, 0) / weightSum);
    return {
      talentProfileId: person.id,
      talentName: `${person.firstName} ${person.lastName}`,
      status: person.status,
      availabilityStatus,
      totalScore,
      components,
      ai,
    };
  }

  private skillGroupScore(
    requirements: Array<{ skillId: string; minLevel: string | null; minYears: number | null }>,
    skillById: Map<string, { level: string; years: number | null }>,
  ) {
    if (requirements.length === 0) {
      return 50;
    }
    const scores = requirements.map((requirement) => {
      const have = skillById.get(requirement.skillId);
      if (!have) {
        return 0;
      }
      let score = 70;
      if (requirement.minLevel) {
        score += (LEVEL_RANK[have.level] ?? 0) >= (LEVEL_RANK[requirement.minLevel] ?? 0) ? 20 : -20;
      }
      if (requirement.minYears != null) {
        score += (have.years ?? 0) >= requirement.minYears ? 10 : -10;
      }
      return Math.max(0, Math.min(100, score));
    });
    return Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length);
  }

  private textMatch(needed: string | null, actual: string | null) {
    if (!needed) {
      return 50;
    }
    if (!actual) {
      return 40;
    }
    return needed.trim().toLowerCase() === actual.trim().toLowerCase() ? 100 : 25;
  }

  private async assertCapacity(
    organizationId: string,
    talentProfileId: string,
    startDate: Date,
    endDate: Date | null,
    percent: number,
    override: boolean,
    ignoreId?: string,
  ) {
    const rows = await this.prisma.allocation.findMany({
      where: {
        organizationId,
        talentProfileId,
        status: 'ACTIVE',
        ...(ignoreId ? { id: { not: ignoreId } } : {}),
      },
    });
    const overlapping = rows.filter((row) => overlaps(row.startDate, row.endDate, startDate, endDate));
    const booked = overlapping.reduce((sum, row) => sum + row.percent, 0) + percent;
    if (booked > 100 && !override) {
      throw conflict('This allocation overlaps existing capacity. An override permission is required.');
    }
  }

  private async reconcileAvailability(organizationId: string, actorUserId: string, talentProfileId: string) {
    const existing = await this.ensureAvailability(organizationId, talentProfileId);
    if (existing.status === 'UNAVAILABLE') {
      return;
    }
    const active = await this.prisma.allocation.findMany({
      where: { organizationId, talentProfileId, status: 'ACTIVE' },
    });
    const booked = active.reduce((sum, row) => sum + row.percent, 0);
    const talent = await this.prisma.talentProfile.findFirst({ where: { id: talentProfileId } });
    let status: (typeof AVAIL)[number] = 'AVAILABLE';
    let availablePercent = 100;
    let benchStartedAt = existing.benchStartedAt;
    if (booked >= 100) {
      status = 'ALLOCATED';
      availablePercent = 0;
      benchStartedAt = null;
    } else if (booked > 0) {
      status = 'PARTIAL';
      availablePercent = Math.max(0, 100 - booked);
      benchStartedAt = null;
    } else if (talent?.status === 'BENCH') {
      status = 'BENCH';
      benchStartedAt = existing.benchStartedAt ?? new Date();
    }
    await this.prisma.talentAvailability.update({
      where: { talentProfileId },
      data: { status, availablePercent, benchStartedAt, updatedBy: actorUserId },
    });
    await this.events.emit({
      organizationId,
      actorUserId,
      name: 'TalentAvailabilityChanged',
      resourceType: 'talent_availability',
      resourceId: talentProfileId,
    });
  }

  private async ensureAvailability(organizationId: string, talentProfileId: string) {
    const existing = await this.prisma.talentAvailability.findUnique({
      where: { talentProfileId },
      include: { talent: true },
    });
    if (existing) {
      return existing;
    }
    return this.prisma.talentAvailability.create({
      data: { talentProfileId, organizationId, status: 'AVAILABLE', availablePercent: 100 },
      include: { talent: true },
    });
  }

  private async ensureSkill(organizationId: string, name: string) {
    const normalized = name.trim();
    const existing = await this.prisma.skill.findUnique({
      where: { organizationId_name: { organizationId, name: normalized } },
    });
    if (existing) {
      return existing;
    }
    return this.prisma.skill.create({ data: { id: newId(), organizationId, name: normalized } });
  }

  private parseRequestInput(body: Record<string, unknown>) {
    return {
      ...(this.optionalEnum(body.sourceType, SOURCES, 'sourceType')
        ? { sourceType: this.optionalEnum(body.sourceType, SOURCES, 'sourceType') }
        : {}),
      ...(body.sourceId !== undefined ? { sourceId: this.optionalString(body.sourceId) } : {}),
      ...(this.optionalEnum(body.status, REQUEST_STATUSES, 'status')
        ? { status: this.optionalEnum(body.status, REQUEST_STATUSES, 'status') }
        : {}),
      ...(body.startDate !== undefined ? { startDate: this.parseDate(body.startDate) } : {}),
      ...(body.endDate !== undefined ? { endDate: this.parseDate(body.endDate) } : {}),
      ...(body.roleCount !== undefined ? { roleCount: Math.max(1, this.optionalInt(body.roleCount) ?? 1) } : {}),
      ...(body.allocationPercent !== undefined
        ? { allocationPercent: this.clampPercent(this.optionalInt(body.allocationPercent) ?? 100) }
        : {}),
      ...(body.location !== undefined ? { location: this.optionalString(body.location) } : {}),
      ...(body.timezone !== undefined ? { timezone: this.optionalString(body.timezone) } : {}),
      ...(body.seniority !== undefined ? { seniority: this.optionalString(body.seniority) } : {}),
      ...(body.englishLevel !== undefined ? { englishLevel: this.optionalString(body.englishLevel) } : {}),
      ...(body.budgetAmount !== undefined ? { budgetAmount: this.optionalInt(body.budgetAmount) } : {}),
      ...(body.budgetCurrency !== undefined ? { budgetCurrency: this.optionalString(body.budgetCurrency) } : {}),
      ...(body.notes !== undefined ? { notes: this.optionalString(body.notes) } : {}),
    };
  }

  private assertFinanceRates(body: Record<string, unknown>, modules: string[]) {
    if ((body.billingRate !== undefined || body.costRate !== undefined) && !modules.includes(MODULE_KEYS.FINANCE)) {
      throw forbidden('Billing and cost rates require the Finance module.');
    }
  }

  private toRequestList(row: {
    id: string;
    title: string;
    sourceType: string;
    status: string;
    startDate: Date | null;
    endDate: Date | null;
    roleCount: number;
    allocationPercent: number;
    updatedAt: Date;
  }): StaffingRequestListItem {
    return {
      id: row.id,
      title: row.title,
      sourceType: row.sourceType,
      status: row.status,
      startDate: this.isoDate(row.startDate),
      endDate: this.isoDate(row.endDate),
      roleCount: row.roleCount,
      allocationPercent: row.allocationPercent,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toRequest(
    row: {
      id: string;
      title: string;
      sourceType: string;
      sourceId: string | null;
      status: string;
      startDate: Date | null;
      endDate: Date | null;
      roleCount: number;
      allocationPercent: number;
      location: string | null;
      timezone: string | null;
      seniority: string | null;
      englishLevel: string | null;
      budgetAmount: number | null;
      budgetCurrency: string | null;
      notes: string | null;
      updatedAt: Date;
      requirements: Array<{
        id: string;
        skillId: string;
        priority: string;
        minLevel: string | null;
        minYears: number | null;
        weight: number;
        skill: { name: string };
      }>;
      allocations: Array<{
        id: string;
        talentProfileId: string;
        requestId: string | null;
        startDate: Date;
        endDate: Date | null;
        percent: number;
        billingRate: number | null;
        costRate: number | null;
        status: string;
        overrideOverlap: boolean;
        updatedAt: Date;
        talent: { firstName: string; lastName: string };
        request: { title: string } | null;
      }>;
    },
    modules: string[],
  ): StaffingRequestRecord {
    return {
      ...this.toRequestList(row),
      sourceId: row.sourceId,
      location: row.location,
      timezone: row.timezone,
      seniority: row.seniority,
      englishLevel: row.englishLevel,
      budgetAmount: row.budgetAmount,
      budgetCurrency: row.budgetCurrency,
      notes: row.notes,
      requirements: row.requirements.map((item) => this.toRequirement(item)),
      allocations: row.allocations.map((item) => this.toAllocation(item, modules)),
    };
  }

  private toRequirement(row: {
    id: string;
    skillId: string;
    priority: string;
    minLevel: string | null;
    minYears: number | null;
    weight: number;
    skill: { name: string };
  }): StaffingRequirementRecord {
    return {
      id: row.id,
      skillId: row.skillId,
      skillName: row.skill.name,
      priority: row.priority as 'REQUIRED' | 'PREFERRED',
      minLevel: row.minLevel,
      minYears: row.minYears,
      weight: row.weight,
    };
  }

  private toAllocation(
    row: {
      id: string;
      talentProfileId: string;
      requestId: string | null;
      projectId?: string | null;
      startDate: Date;
      endDate: Date | null;
      percent: number;
      billingRate: number | null;
      costRate: number | null;
      status: string;
      overrideOverlap: boolean;
      updatedAt: Date;
      talent: { firstName: string; lastName: string };
      request: { title: string } | null;
      project?: { name: string } | null;
    },
    modules: string[],
  ): AllocationRecord {
    const finance = modules.includes(MODULE_KEYS.FINANCE);
    const talentName = row.talent
      ? `${row.talent.firstName} ${row.talent.lastName}`.trim()
      : 'Unknown';
    return {
      id: row.id,
      talentProfileId: row.talentProfileId,
      talentName: talentName || 'Unknown',
      requestId: row.requestId,
      requestTitle: row.request?.title ?? null,
      projectId: 'projectId' in row ? (row.projectId as string | null) : null,
      projectName: row.project?.name ?? null,
      startDate: this.isoDate(row.startDate) ?? '',
      endDate: this.isoDate(row.endDate),
      percent: row.percent,
      billingRate: finance ? row.billingRate : null,
      costRate: finance ? row.costRate : null,
      status: row.status,
      overrideOverlap: row.overrideOverlap,
      updatedAt: this.isoDateTime(row.updatedAt),
    };
  }

  private toAvailability(
    row: {
      talentProfileId: string;
      status: string;
      availableFrom: Date | null;
      availablePercent: number;
      benchStartedAt: Date | null;
      notes: string | null;
      updatedAt: Date;
    },
    talent: { firstName: string; lastName: string },
  ): AvailabilityRecord {
    return {
      talentProfileId: row.talentProfileId,
      talentName: `${talent.firstName} ${talent.lastName}`,
      status: row.status,
      availableFrom: this.isoDate(row.availableFrom),
      availablePercent: row.availablePercent,
      benchStartedAt: this.isoDate(row.benchStartedAt),
      notes: row.notes,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private optionalEnum<T extends readonly string[]>(value: unknown, allowed: T, field: string): T[number] | undefined {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    if (typeof value !== 'string' || !allowed.includes(value)) {
      throw validationError(`Invalid ${field}.`);
    }
    return value as T[number];
  }

  private requiredString(value: unknown, field: string) {
    const text = this.optionalString(value);
    if (!text) {
      throw validationError(`${field} is required.`);
    }
    return text;
  }

  private optionalString(value: unknown) {
    if (value === undefined || value === null) {
      return undefined;
    }
    const text = String(value).trim();
    return text.length ? text : null;
  }

  private optionalInt(value: unknown) {
    if (value === undefined || value === null || value === '') {
      return null;
    }
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      throw validationError('Invalid number.');
    }
    return Math.round(parsed);
  }

  private clampPercent(value: number) {
    return Math.max(0, Math.min(100, value));
  }

  private requireDate(value: unknown, field: string) {
    const parsed = this.parseDate(value);
    if (!parsed) {
      throw validationError(`${field} is required.`);
    }
    return parsed;
  }

  private parseDate(value: unknown) {
    const text = this.optionalString(value);
    if (!text) {
      return null;
    }
    const parsed = new Date(text);
    if (Number.isNaN(parsed.getTime())) {
      throw validationError('Invalid date.');
    }
    return parsed;
  }

  private isoDate(value: Date | null) {
    const stamp = this.isoDateTime(value);
    return stamp ? stamp.slice(0, 10) : null;
  }

  private isoDateTime(value: Date | string | null | undefined) {
    if (!value) {
      return '';
    }
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      return value.toISOString();
    }
    const text = String(value);
    const parsed = new Date(text);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
    return text;
  }
}

function overlaps(leftStart: Date | null, leftEnd: Date | null, rightStart: Date, rightEnd: Date | null) {
  const aStart = leftStart ?? new Date(0);
  const aEnd = leftEnd ?? new Date('9999-12-31');
  const bEnd = rightEnd ?? new Date('9999-12-31');
  return aStart <= bEnd && rightStart <= aEnd;
}

function startOfWeek(date: Date) {
  const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = next.getUTCDay() || 7;
  next.setUTCDate(next.getUTCDate() - day + 1);
  return next;
}

function round1(value: number) {
  return Math.round(value * 10) / 10;
}
