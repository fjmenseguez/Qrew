import { Inject, Injectable } from '@nestjs/common';
import {
  FEATURE_KEYS,
  MODULE_KEYS,
  type AllocationRecord,
  type DeliveryHealthSnapshotRecord,
  type DeliveryMemberRecord,
  type DeliveryMilestoneRecord,
  type DeliveryProjectListItem,
  type DeliveryProjectRecord,
  type DeliverySnapshot,
} from '@qrew/types';
import { featureNotEnabled, notFound, validationError } from '../../common/app.exception.js';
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

const STATUSES = ['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED'] as const;
const BILLING = ['TIME_AND_MATERIAL', 'FIXED_PRICE', 'RETAINER', 'INTERNAL'] as const;
const MILESTONES = ['UPCOMING', 'IN_PROGRESS', 'DONE', 'AT_RISK', 'MISSED'] as const;
const HEALTH = ['GREEN', 'YELLOW', 'RED'] as const;
const MEMBER_ROLES = ['MANAGER', 'MEMBER'] as const;
const BILL_RATE_PERIODS = ['HOURLY', 'MONTHLY'] as const;
const DEFAULT_PROJECT_TASKS: Array<{ name: string; billable: boolean; multiplier: number; sortOrder: number }> = [
  { name: '1.Regular', billable: true, multiplier: 1, sortOrder: 1 },
  { name: '2.Overtime', billable: true, multiplier: 1.5, sortOrder: 2 },
  { name: '3.Internal Projects', billable: false, multiplier: 0, sortOrder: 3 },
  { name: '4.PTO', billable: false, multiplier: 0, sortOrder: 4 },
  { name: '5.Candidate Interview', billable: false, multiplier: 0, sortOrder: 5 },
  { name: '6.Bench', billable: false, multiplier: 0, sortOrder: 6 },
  { name: '7.Holiday', billable: false, multiplier: 0, sortOrder: 7 },
  { name: 'Unpaid Time Off', billable: false, multiplier: 0, sortOrder: 8 },
];

const projectInclude = {
  account: true,
  members: { include: { talent: true } },
  tasks: { orderBy: [{ sortOrder: 'asc' as const }, { createdAt: 'asc' as const }] },
  milestones: { orderBy: { dueDate: 'asc' as const } },
  health: { orderBy: { capturedAt: 'desc' as const } },
  allocations: { include: { talent: true, request: true } },
};

@Injectable()
export class DeliveryService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(DomainEventService) private readonly events: DomainEventService,
  ) {}

  async snapshot(organizationId: string): Promise<DeliverySnapshot> {
    const today = new Date();
    const [activeProjects, atRiskProjects, overdueMilestones, teamMembers] = await this.prisma.$transaction([
      this.prisma.deliveryProject.count({ where: { organizationId, deletedAt: null, status: 'ACTIVE' } }),
      this.prisma.deliveryHealthSnapshot.count({
        where: {
          project: { organizationId, deletedAt: null, status: 'ACTIVE' },
          OR: [
            { schedule: 'RED' },
            { budget: 'RED' },
            { team: 'RED' },
            { client: 'RED' },
            { scope: 'RED' },
            { delivery: 'RED' },
          ],
        },
      }),
      this.prisma.deliveryMilestone.count({
        where: {
          project: { organizationId, deletedAt: null },
          status: { not: 'DONE' },
          dueDate: { lt: today },
        },
      }),
      this.prisma.deliveryProjectMember.count({
        where: { project: { organizationId, deletedAt: null } },
      }),
    ]);
    return { activeProjects, atRiskProjects, overdueMilestones, teamMembers };
  }

  async listProjects(organizationId: string, query: Record<string, string | undefined>) {
    const list = parseListQuery(query);
    const extras = columnClauses(list.columns, {
      name: (value) => ({ name: insensitiveContains(value) }),
      status: (value) =>
        STATUSES.includes(value as (typeof STATUSES)[number]) ? { status: value } : null,
    });
    const where = {
      organizationId,
      deletedAt: null,
      ...(query.status ? { status: this.requireEnum(query.status, STATUSES, 'status') } : {}),
      ...(query.q?.trim()
        ? { name: { contains: query.q.trim(), mode: 'insensitive' as const } }
        : {}),
      ...(extras.length > 0 ? { AND: extras } : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.deliveryProject.count({ where }),
      this.prisma.deliveryProject.findMany({
        where,
        include: { account: true, members: true, health: { orderBy: { capturedAt: 'desc' }, take: 1 } },
        orderBy: orderByField(list.sort, list.order, ['name', 'status', 'updatedAt'], { updatedAt: 'desc' }),
        skip: list.skip,
        take: list.pageSize,
      }),
    ]);
    return {
      data: rows.map((row) => this.toList(row)),
      pagination: paginationMeta(list.page, list.pageSize, total),
    };
  }

  async createProject(
    organizationId: string,
    actorUserId: string,
    body: Record<string, unknown>,
    modules: string[],
  ) {
    const name = this.requiredString(body.name, 'name');
    const accountId = await this.resolveAccount(organizationId, body.accountId, modules);
    const billRate = this.parseOptNumber(body.billRate);
    const billRatePeriod = this.optionalEnum(body.billRatePeriod, BILL_RATE_PERIODS, 'billRatePeriod') ?? 'HOURLY';
    const currency = this.optionalString(body.currency)?.toUpperCase() || 'USD';
    const projectId = newId();
    await this.prisma.deliveryProject.create({
      data: {
        id: projectId,
        organizationId,
        name,
        accountId,
        description: this.optionalString(body.description) ?? null,
        status: this.optionalEnum(body.status, STATUSES, 'status') ?? 'PLANNED',
        billingModel: this.optionalEnum(body.billingModel, BILLING, 'billingModel') ?? 'TIME_AND_MATERIAL',
        managerName: this.optionalString(body.managerName) ?? null,
        billRate,
        billRatePeriod,
        currency,
        startDate: this.parseDate(body.startDate),
        endDate: this.parseDate(body.endDate),
        notes: this.optionalString(body.notes) ?? null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      },
    });
    await this.seedDefaultTasks(projectId, billRate);
    const row = await this.prisma.deliveryProject.findUniqueOrThrow({
      where: { id: projectId },
      include: projectInclude,
    });
    await this.events.emit({
      organizationId,
      actorUserId,
      name: 'ProjectCreated',
      resourceType: 'delivery_project',
      resourceId: row.id,
    });
    return this.toProject(row, modules);
  }

  private async seedDefaultTasks(projectId: string, baseBillRate: number | null) {
    await this.prisma.deliveryProjectTask.createMany({
      data: DEFAULT_PROJECT_TASKS.map((t) => ({
        id: newId(),
        projectId,
        name: t.name,
        billable: t.billable,
        billRate:
          t.billable && baseBillRate != null
            ? Math.round(baseBillRate * t.multiplier * 100) / 100
            : 0,
        payRate: 0,
        sortOrder: t.sortOrder,
      })),
    });
  }

  private parseOptNumber(value: unknown): number | null {
    if (value === undefined || value === null || value === '') {
      return null;
    }
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
      throw validationError('Rate must be a non-negative number.');
    }
    return n;
  }

  async getProject(organizationId: string, id: string, modules: string[]) {
    let row = await this.prisma.deliveryProject.findFirst({
      where: { id, organizationId, deletedAt: null },
      include: projectInclude,
    });
    if (!row) {
      throw notFound('Project not found.');
    }
    if ((row.tasks ?? []).length === 0) {
      await this.seedDefaultTasks(row.id, row.billRate != null ? Number(row.billRate) : null);
      row = await this.prisma.deliveryProject.findFirstOrThrow({
        where: { id, organizationId, deletedAt: null },
        include: projectInclude,
      });
    }
    return this.toProject(row, modules);
  }

  async addTask(
    organizationId: string,
    projectId: string,
    body: { name?: unknown; billable?: unknown; billRate?: unknown; payRate?: unknown },
    modules: string[],
  ) {
    const project = await this.prisma.deliveryProject.findFirst({
      where: { id: projectId, organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!project) {
      throw notFound('Project not found.');
    }
    const name = this.requiredString(body.name, 'name');
    const count = await this.prisma.deliveryProjectTask.count({ where: { projectId } });
    await this.prisma.deliveryProjectTask.create({
      data: {
        id: newId(),
        projectId,
        name,
        billable: body.billable === undefined ? true : Boolean(body.billable),
        billRate: this.parseOptNumber(body.billRate) ?? 0,
        payRate: this.parseOptNumber(body.payRate) ?? 0,
        sortOrder: count + 1,
      },
    });
    return this.getProject(organizationId, projectId, modules);
  }

  async removeTask(organizationId: string, projectId: string, taskId: string, modules: string[]) {
    const task = await this.prisma.deliveryProjectTask.findFirst({
      where: { id: taskId, projectId, project: { organizationId, deletedAt: null } },
      select: { id: true },
    });
    if (!task) {
      throw notFound('Task not found.');
    }
    await this.prisma.deliveryProjectTask.delete({ where: { id: taskId } });
    return this.getProject(organizationId, projectId, modules);
  }

  async updateTask(
    organizationId: string,
    projectId: string,
    taskId: string,
    body: { name?: unknown; billable?: unknown; billRate?: unknown; payRate?: unknown },
    modules: string[],
  ) {
    const task = await this.prisma.deliveryProjectTask.findFirst({
      where: { id: taskId, projectId, project: { organizationId, deletedAt: null } },
      select: { id: true },
    });
    if (!task) {
      throw notFound('Task not found.');
    }
    const data: Record<string, unknown> = {};
    if (body.name !== undefined) {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name) throw validationError('Task name cannot be empty.');
      data.name = name;
    }
    if (body.billable !== undefined) {
      data.billable = Boolean(body.billable);
    }
    if (body.billRate !== undefined) {
      data.billRate = this.parseOptNumber(body.billRate) ?? 0;
    }
    if (body.payRate !== undefined) {
      data.payRate = this.parseOptNumber(body.payRate) ?? 0;
    }
    await this.prisma.deliveryProjectTask.update({ where: { id: taskId }, data });
    return this.getProject(organizationId, projectId, modules);
  }

  async updateProject(
    organizationId: string,
    actorUserId: string,
    id: string,
    body: Record<string, unknown>,
    modules: string[],
  ) {
    const existing = await this.prisma.deliveryProject.findFirst({
      where: { id, organizationId, deletedAt: null },
    });
    if (!existing) {
      throw notFound('Project not found.');
    }
    const accountId =
      body.accountId !== undefined ? await this.resolveAccount(organizationId, body.accountId, modules) : existing.accountId;
    const nextStatus = this.optionalEnum(body.status, STATUSES, 'status');
    const row = await this.prisma.deliveryProject.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: this.requiredString(body.name, 'name') } : {}),
        accountId,
        ...(body.description !== undefined ? { description: this.optionalString(body.description) ?? null } : {}),
        ...(nextStatus ? { status: nextStatus } : {}),
        ...(this.optionalEnum(body.billingModel, BILLING, 'billingModel')
          ? { billingModel: this.optionalEnum(body.billingModel, BILLING, 'billingModel') }
          : {}),
        ...(body.managerName !== undefined ? { managerName: this.optionalString(body.managerName) ?? null } : {}),
        ...(body.billRate !== undefined ? { billRate: this.parseOptNumber(body.billRate) } : {}),
        ...(body.billRatePeriod !== undefined
          ? { billRatePeriod: this.optionalEnum(body.billRatePeriod, BILL_RATE_PERIODS, 'billRatePeriod') ?? 'HOURLY' }
          : {}),
        ...(body.currency !== undefined
          ? { currency: this.optionalString(body.currency)?.toUpperCase() || 'USD' }
          : {}),
        ...(body.startDate !== undefined ? { startDate: this.parseDate(body.startDate) } : {}),
        ...(body.endDate !== undefined ? { endDate: this.parseDate(body.endDate) } : {}),
        ...(body.notes !== undefined ? { notes: this.optionalString(body.notes) ?? null } : {}),
        updatedBy: actorUserId,
      },
      include: projectInclude,
    });
    if (nextStatus && nextStatus !== existing.status) {
      await this.events.emit({
        organizationId,
        actorUserId,
        name: 'ProjectStatusChanged',
        resourceType: 'delivery_project',
        resourceId: id,
      });
    }
    return this.toProject(row, modules);
  }

  async addMember(organizationId: string, actorUserId: string, projectId: string, body: Record<string, unknown>, modules: string[]) {
    await this.getProject(organizationId, projectId, modules);
    const talentProfileId = this.optionalString(body.talentProfileId);
    let name = this.optionalString(body.name) ?? null;
    if (talentProfileId) {
      const talent = await this.prisma.talentProfile.findFirst({
        where: { id: talentProfileId, organizationId, deletedAt: null },
      });
      if (!talent) {
        throw notFound('Talent profile not found.');
      }
      name = `${talent.firstName} ${talent.lastName}`;
    }
    if (!name) {
      throw validationError('name or talentProfileId is required.');
    }
    await this.prisma.deliveryProjectMember.create({
      data: {
        id: newId(),
        projectId,
        talentProfileId: talentProfileId ?? null,
        name,
        role: this.optionalEnum(body.role, MEMBER_ROLES, 'role') ?? 'MEMBER',
        createdBy: actorUserId,
      },
    });
    return this.getProject(organizationId, projectId, modules);
  }

  async removeMember(organizationId: string, projectId: string, memberId: string, modules: string[]) {
    await this.getProject(organizationId, projectId, modules);
    const row = await this.prisma.deliveryProjectMember.findFirst({ where: { id: memberId, projectId } });
    if (!row) {
      throw notFound('Member not found.');
    }
    await this.prisma.deliveryProjectMember.delete({ where: { id: memberId } });
    return this.getProject(organizationId, projectId, modules);
  }

  async addMilestone(
    organizationId: string,
    actorUserId: string,
    projectId: string,
    body: Record<string, unknown>,
    modules: string[],
    features: string[],
  ) {
    if (!features.includes(FEATURE_KEYS.DELIVERY_MILESTONES)) {
      throw featureNotEnabled(FEATURE_KEYS.DELIVERY_MILESTONES);
    }
    await this.getProject(organizationId, projectId, modules);
    const dueDate = this.parseDate(body.dueDate);
    const status = this.optionalEnum(body.status, MILESTONES, 'status') ?? 'UPCOMING';
    const row = await this.prisma.deliveryMilestone.create({
      data: {
        id: newId(),
        projectId,
        name: this.requiredString(body.name, 'name'),
        dueDate,
        ownerName: this.optionalString(body.ownerName) ?? null,
        status,
        description: this.optionalString(body.description) ?? null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      },
    });
    if (dueDate && dueDate.getTime() < Date.now() && status !== 'DONE') {
      await this.events.emit({
        organizationId,
        actorUserId,
        name: 'MilestoneDue',
        resourceType: 'delivery_milestone',
        resourceId: row.id,
      });
    }
    return this.getProject(organizationId, projectId, modules);
  }

  async updateMilestone(
    organizationId: string,
    actorUserId: string,
    projectId: string,
    milestoneId: string,
    body: Record<string, unknown>,
    modules: string[],
    features: string[],
  ) {
    if (!features.includes(FEATURE_KEYS.DELIVERY_MILESTONES)) {
      throw featureNotEnabled(FEATURE_KEYS.DELIVERY_MILESTONES);
    }
    await this.getProject(organizationId, projectId, modules);
    const existing = await this.prisma.deliveryMilestone.findFirst({ where: { id: milestoneId, projectId } });
    if (!existing) {
      throw notFound('Milestone not found.');
    }
    const dueDate = body.dueDate !== undefined ? this.parseDate(body.dueDate) : existing.dueDate;
    const status = this.optionalEnum(body.status, MILESTONES, 'status') ?? existing.status;
    await this.prisma.deliveryMilestone.update({
      where: { id: milestoneId },
      data: {
        ...(body.name !== undefined ? { name: this.requiredString(body.name, 'name') } : {}),
        dueDate,
        ...(body.ownerName !== undefined ? { ownerName: this.optionalString(body.ownerName) ?? null } : {}),
        status,
        ...(body.description !== undefined ? { description: this.optionalString(body.description) ?? null } : {}),
        updatedBy: actorUserId,
      },
    });
    if (dueDate && dueDate.getTime() < Date.now() && status !== 'DONE') {
      await this.events.emit({
        organizationId,
        actorUserId,
        name: 'MilestoneDue',
        resourceType: 'delivery_milestone',
        resourceId: milestoneId,
      });
    }
    return this.getProject(organizationId, projectId, modules);
  }

  async captureHealth(
    organizationId: string,
    actorUserId: string,
    projectId: string,
    body: Record<string, unknown>,
    modules: string[],
    features: string[],
  ) {
    if (!features.includes(FEATURE_KEYS.DELIVERY_HEALTH)) {
      throw featureNotEnabled(FEATURE_KEYS.DELIVERY_HEALTH);
    }
    await this.getProject(organizationId, projectId, modules);
    const snapshot = await this.prisma.deliveryHealthSnapshot.create({
      data: {
        id: newId(),
        projectId,
        schedule: this.requireEnum(body.schedule, HEALTH, 'schedule'),
        budget: this.requireEnum(body.budget, HEALTH, 'budget'),
        team: this.requireEnum(body.team, HEALTH, 'team'),
        client: this.requireEnum(body.client, HEALTH, 'client'),
        scope: this.requireEnum(body.scope, HEALTH, 'scope'),
        delivery: this.requireEnum(body.delivery, HEALTH, 'delivery'),
        notes: this.optionalString(body.notes) ?? null,
        createdBy: actorUserId,
      },
    });
    await this.events.emit({
      organizationId,
      actorUserId,
      name: 'ProjectHealthChanged',
      resourceType: 'delivery_health',
      resourceId: snapshot.id,
    });
    return this.getProject(organizationId, projectId, modules);
  }

  private async resolveAccount(organizationId: string, value: unknown, modules: string[]) {
    const accountId = this.optionalString(value);
    if (!accountId) {
      return null;
    }
    if (!modules.includes(MODULE_KEYS.CRM)) {
      throw validationError('Account references require the CRM module.');
    }
    const account = await this.prisma.account.findFirst({
      where: { id: accountId, organizationId, deletedAt: null },
    });
    if (!account) {
      throw notFound('Account not found.');
    }
    return account.id;
  }

  private toList(row: {
    id: string;
    name: string;
    status: string;
    billingModel: string;
    startDate: Date | null;
    endDate: Date | null;
    updatedAt: Date;
    account: { name: string } | null;
    members: unknown[];
    health: Array<{
      schedule: string;
      budget: string;
      team: string;
      client: string;
      scope: string;
      delivery: string;
    }>;
  }): DeliveryProjectListItem {
    const health = Array.isArray(row.health) ? row.health : [];
    const members = Array.isArray(row.members) ? row.members : [];
    const latest = health[0];
    return {
      id: row.id,
      name: row.name,
      status: row.status,
      billingModel: row.billingModel,
      accountName: row.account?.name ?? null,
      startDate: this.isoDate(row.startDate),
      endDate: this.isoDate(row.endDate),
      memberCount: members.length,
      overallHealth: latest ? this.worstHealth(latest) : null,
      updatedAt: this.isoDateTime(row.updatedAt),
    };
  }

  private toProject(
    row: {
      id: string;
      name: string;
      description: string | null;
      status: string;
      billingModel: string;
      accountId: string | null;
      managerName: string | null;
      billRate?: unknown;
      billRatePeriod?: string;
      currency?: string;
      notes: string | null;
      startDate: Date | null;
      endDate: Date | null;
      updatedAt: Date;
      account: { name: string } | null;
      tasks?: Array<{
        id: string;
        name: string;
        billable: boolean;
        billRate: unknown;
        payRate: unknown;
        sortOrder: number;
      }>;
      members: Array<{
        id: string;
        talentProfileId: string | null;
        name: string;
        role: string;
        talent: { firstName: string; lastName: string } | null;
      }>;
      milestones: Array<{
        id: string;
        name: string;
        dueDate: Date | null;
        ownerName: string | null;
        status: string;
        description: string | null;
      }>;
      health: Array<{
        id: string;
        capturedAt: Date;
        schedule: string;
        budget: string;
        team: string;
        client: string;
        scope: string;
        delivery: string;
        notes: string | null;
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
        talent: { firstName: string; lastName: string };
        request: { title: string } | null;
      }>;
    },
    modules: string[],
  ): DeliveryProjectRecord {
    const memberRows = Array.isArray(row.members) ? row.members : [];
    const milestoneRows = Array.isArray(row.milestones) ? row.milestones : [];
    const healthRows = Array.isArray(row.health) ? row.health : [];
    const allocationRows = Array.isArray(row.allocations) ? row.allocations : [];
    const latest = healthRows[0];
    const derived = modules.includes(MODULE_KEYS.STAFFING)
      ? allocationRows
          .filter((item) => item.status === 'ACTIVE')
          .map((item) => ({
            id: item.id,
            talentProfileId: item.talentProfileId,
            talentName: item.talent
              ? `${item.talent.firstName} ${item.talent.lastName}`
              : 'Unknown',
            role: 'MEMBER',
            allocationPercent: item.percent,
            startDate: this.isoDate(item.startDate) ?? '',
            endDate: this.isoDate(item.endDate),
            source: 'ALLOCATION' as const,
          }))
      : [];
    const manual: DeliveryMemberRecord[] = memberRows.map((item) => ({
      id: item.id,
      talentProfileId: item.talentProfileId,
      talentName: item.talent ? `${item.talent.firstName} ${item.talent.lastName}` : item.name,
      role: item.role,
      source: 'MANUAL',
    }));
    const seen = new Set(manual.map((item) => item.talentProfileId).filter(Boolean));
    const members = [
      ...manual,
      ...derived.filter((item) => !item.talentProfileId || !seen.has(item.talentProfileId)),
    ];
    return {
      ...this.toList({ ...row, members: memberRows, health: latest ? [latest] : [] }),
      description: row.description,
      accountId: row.accountId,
      managerName: row.managerName,
      billRate: row.billRate != null ? Number(row.billRate) : null,
      billRatePeriod: (row.billRatePeriod === 'MONTHLY' ? 'MONTHLY' : 'HOURLY') as 'HOURLY' | 'MONTHLY',
      currency: row.currency ?? 'USD',
      notes: row.notes,
      tasks: (row.tasks ?? []).map((t) => ({
        id: t.id,
        name: t.name,
        billable: t.billable,
        billRate: t.billRate != null ? Number(t.billRate) : null,
        payRate: t.payRate != null ? Number(t.payRate) : null,
        sortOrder: t.sortOrder,
      })),
      members,
      milestones: milestoneRows.map((item) => this.toMilestone(item)),
      health: healthRows.map((item) => this.toHealth(item)),
      allocations: modules.includes(MODULE_KEYS.STAFFING)
        ? allocationRows.map((item) => this.toAllocation(item, row.name))
        : [],
    };
  }

  private toMilestone(row: {
    id: string;
    name: string;
    dueDate: Date | null;
    ownerName: string | null;
    status: string;
    description: string | null;
  }): DeliveryMilestoneRecord {
    return {
      id: row.id,
      name: row.name,
      dueDate: this.isoDate(row.dueDate),
      ownerName: row.ownerName,
      status: row.status,
      description: row.description,
    };
  }

  private toHealth(row: {
    id: string;
    capturedAt: Date;
    schedule: string;
    budget: string;
    team: string;
    client: string;
    scope: string;
    delivery: string;
    notes: string | null;
  }): DeliveryHealthSnapshotRecord {
    return {
      id: row.id,
      capturedAt: row.capturedAt.toISOString(),
      schedule: row.schedule,
      budget: row.budget,
      team: row.team,
      client: row.client,
      scope: row.scope,
      delivery: row.delivery,
      notes: row.notes,
    };
  }

  private toAllocation(row: {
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
    talent: { firstName: string; lastName: string };
    request: { title: string } | null;
  }, projectName: string | null): AllocationRecord {
    return {
      id: row.id,
      talentProfileId: row.talentProfileId,
      talentName: `${row.talent.firstName} ${row.talent.lastName}`,
      requestId: row.requestId,
      requestTitle: row.request?.title ?? null,
      projectId: row.projectId,
      projectName,
      startDate: this.isoDate(row.startDate) ?? '',
      endDate: this.isoDate(row.endDate),
      percent: row.percent,
      billingRate: null,
      costRate: null,
      status: row.status,
      overrideOverlap: row.overrideOverlap,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private worstHealth(row: {
    schedule: string;
    budget: string;
    team: string;
    client: string;
    scope: string;
    delivery: string;
  }) {
    const values = [row.schedule, row.budget, row.team, row.client, row.scope, row.delivery];
    if (values.includes('RED')) {
      return 'RED';
    }
    if (values.includes('YELLOW')) {
      return 'YELLOW';
    }
    return 'GREEN';
  }

  private optionalEnum<T extends readonly string[]>(value: unknown, allowed: T, field: string): T[number] | undefined {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    return this.requireEnum(value, allowed, field);
  }

  private requireEnum<T extends readonly string[]>(value: unknown, allowed: T, field: string): T[number] {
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
