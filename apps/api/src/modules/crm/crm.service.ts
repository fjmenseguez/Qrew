import { Inject, Injectable } from '@nestjs/common';
import {
  DEFAULT_OPPORTUNITY_STAGES,
  LEAD_STATUSES,
  PERMISSIONS,
  type AccountRecord,
  type ContactRecord,
  type CrmActivityRecord,
  type ForecastRecord,
  type LeadConversionRecord,
  type LeadRecord,
  type OpportunityRecord,
  type OpportunityStageRecord,
  type SubmissionRail,
} from '@qrew/types';
import { forbidden, notFound, validationError } from '../../common/app.exception.js';
import { newId } from '../../common/ids.js';
import { paginationMeta, parsePage } from '../../common/pagination.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { DomainEventService } from '../events/domain-event.service.js';

const ACCOUNT_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
const CONTACT_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
const LEAD_STATUS_LIST = ['NEW', 'CONTACTED', 'QUALIFIED', 'UNQUALIFIED', 'CONVERTED'] as const;
const OPPORTUNITY_TYPES = ['NEW_BUSINESS', 'RENEWAL', 'EXPANSION'] as const;
const OUTCOMES = ['OPEN', 'WON', 'LOST'] as const;
const ACTIVITY_TYPES = ['NOTE', 'TASK', 'CALL', 'MEETING'] as const;
const SUBJECT_TYPES = ['ACCOUNT', 'CONTACT', 'LEAD', 'OPPORTUNITY'] as const;
const RAILS = ['info', 'purple', 'success', 'danger', 'muted'] as const;

type LeadStatus = (typeof LEAD_STATUS_LIST)[number];
type OpportunityOutcome = (typeof OUTCOMES)[number];
type CrmSubjectType = (typeof SUBJECT_TYPES)[number];

const LEAD_TRANSITIONS: Record<LeadStatus, LeadStatus[]> = {
  NEW: ['CONTACTED', 'QUALIFIED', 'UNQUALIFIED'],
  CONTACTED: ['QUALIFIED', 'UNQUALIFIED'],
  QUALIFIED: ['UNQUALIFIED'],
  UNQUALIFIED: ['CONTACTED', 'QUALIFIED'],
  CONVERTED: [],
};

const opportunityInclude = { account: true };

@Injectable()
export class CrmService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(DomainEventService) private readonly events: DomainEventService,
  ) {}

  async ensurePipeline(organizationId: string) {
    const count = await this.prisma.opportunityPipelineStage.count({ where: { organizationId } });
    if (count > 0) {
      return;
    }
    await this.prisma.opportunityPipelineStage.createMany({
      data: DEFAULT_OPPORTUNITY_STAGES.map((stage) => ({
        id: newId(),
        organizationId,
        key: stage.key,
        name: stage.name,
        sortOrder: stage.sortOrder,
        rail: stage.rail,
        outcome: stage.outcome,
      })),
    });
  }

  async listPipeline(organizationId: string): Promise<OpportunityStageRecord[]> {
    await this.ensurePipeline(organizationId);
    const rows = await this.prisma.opportunityPipelineStage.findMany({
      where: { organizationId },
      orderBy: { sortOrder: 'asc' },
    });
    return rows.map((row) => this.toStage(row));
  }

  async replacePipeline(
    organizationId: string,
    actorUserId: string,
    stages: Array<{ key?: string; name?: string; rail?: string; outcome?: string }>,
  ) {
    if (stages.length === 0) {
      throw validationError('At least one stage is required.');
    }
    const parsed = stages.map((stage, index) => {
      const key = this.requiredString(stage.key, 'key').toUpperCase().replace(/[^A-Z0-9_]/g, '_');
      const outcome = this.optionalEnum(stage.outcome, OUTCOMES, 'outcome') ?? 'OPEN';
      return {
        id: newId(),
        organizationId,
        key,
        name: this.requiredString(stage.name, 'name'),
        sortOrder: index,
        rail: this.optionalEnum(stage.rail, RAILS, 'rail') ?? 'info',
        outcome,
      };
    });
    if (!parsed.some((stage) => stage.outcome === 'WON') || !parsed.some((stage) => stage.outcome === 'LOST')) {
      throw validationError('Pipeline must include a won stage and a lost stage.');
    }
    const keys = parsed.map((stage) => stage.key);
    if (new Set(keys).size !== keys.length) {
      throw validationError('Pipeline stage keys must be unique.');
    }
    const leftover = await this.prisma.opportunity.findMany({
      where: { organizationId, deletedAt: null, stageKey: { notIn: keys } },
      select: { stageKey: true },
    });
    if (leftover.length > 0) {
      const used = [...new Set(leftover.map((row) => row.stageKey))].join(', ');
      throw validationError(`Cannot remove stages still used by opportunities: ${used}.`);
    }
    await this.prisma.$transaction([
      this.prisma.opportunityPipelineStage.deleteMany({ where: { organizationId } }),
      this.prisma.opportunityPipelineStage.createMany({ data: parsed }),
    ]);
    await this.events.emit({
      organizationId,
      actorUserId,
      name: 'OpportunityPipelineReplaced',
      resourceType: 'opportunity_pipeline',
      resourceId: organizationId,
    });
    return this.listPipeline(organizationId);
  }

  async listAccounts(
    organizationId: string,
    query: { q?: string; status?: string; page?: string; pageSize?: string },
  ) {
    const { page, pageSize, skip } = parsePage(query.page, query.pageSize);
    const status = this.optionalEnum(query.status, ACCOUNT_STATUSES, 'status');
    const where = {
      organizationId,
      deletedAt: null,
      ...(status ? { status } : {}),
      ...(query.q?.trim()
        ? {
            OR: [
              { name: { contains: query.q.trim(), mode: 'insensitive' as const } },
              { industry: { contains: query.q.trim(), mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.account.count({ where }),
      this.prisma.account.findMany({ where, orderBy: { updatedAt: 'desc' }, skip, take: pageSize }),
    ]);
    return { data: rows.map((row) => this.toAccount(row)), pagination: paginationMeta(page, pageSize, total) };
  }

  async getAccount(organizationId: string, id: string): Promise<AccountRecord> {
    const row = await this.prisma.account.findFirst({ where: { id, organizationId, deletedAt: null } });
    if (!row) {
      throw notFound('Account not found.');
    }
    return this.toAccount(row);
  }

  async createAccount(organizationId: string, actorUserId: string, body: Record<string, unknown>) {
    const row = await this.prisma.account.create({
      data: {
        id: newId(),
        organizationId,
        name: this.requiredString(body.name, 'name'),
        ...this.parseAccountInput(body),
        ownerUserId: this.optionalString(body.ownerUserId) ?? actorUserId,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      },
    });
    await this.events.emit({
      organizationId,
      actorUserId,
      name: 'AccountCreated',
      resourceType: 'account',
      resourceId: row.id,
    });
    return this.toAccount(row);
  }

  async updateAccount(organizationId: string, actorUserId: string, id: string, body: Record<string, unknown>) {
    await this.getAccount(organizationId, id);
    const row = await this.prisma.account.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: this.requiredString(body.name, 'name') } : {}),
        ...this.parseAccountInput(body),
        updatedBy: actorUserId,
      },
    });
    return this.toAccount(row);
  }

  async archiveAccount(organizationId: string, actorUserId: string, id: string) {
    await this.getAccount(organizationId, id);
    await this.prisma.account.update({
      where: { id },
      data: { deletedAt: new Date(), updatedBy: actorUserId },
    });
    return { ok: true };
  }

  async listContacts(
    organizationId: string,
    query: { q?: string; accountId?: string; page?: string; pageSize?: string },
  ) {
    const { page, pageSize, skip } = parsePage(query.page, query.pageSize);
    const where = {
      organizationId,
      deletedAt: null,
      ...(query.accountId ? { accountId: query.accountId } : {}),
      ...(query.q?.trim()
        ? {
            OR: [
              { firstName: { contains: query.q.trim(), mode: 'insensitive' as const } },
              { lastName: { contains: query.q.trim(), mode: 'insensitive' as const } },
              { email: { contains: query.q.trim(), mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.contact.count({ where }),
      this.prisma.contact.findMany({
        where,
        include: { account: true },
        orderBy: { updatedAt: 'desc' },
        skip,
        take: pageSize,
      }),
    ]);
    return { data: rows.map((row) => this.toContact(row)), pagination: paginationMeta(page, pageSize, total) };
  }

  async getContact(organizationId: string, id: string): Promise<ContactRecord> {
    const row = await this.prisma.contact.findFirst({
      where: { id, organizationId, deletedAt: null },
      include: { account: true },
    });
    if (!row) {
      throw notFound('Contact not found.');
    }
    return this.toContact(row);
  }

  async createContact(organizationId: string, actorUserId: string, body: Record<string, unknown>) {
    const accountId = this.requiredString(body.accountId, 'accountId');
    await this.getAccount(organizationId, accountId);
    const row = await this.prisma.contact.create({
      data: {
        id: newId(),
        organizationId,
        accountId,
        firstName: this.requiredString(body.firstName, 'firstName'),
        lastName: this.requiredString(body.lastName, 'lastName'),
        email: this.requireEmail(body.email),
        ...this.parseContactInput(body),
        ownerUserId: this.optionalString(body.ownerUserId) ?? actorUserId,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      },
      include: { account: true },
    });
    return this.toContact(row);
  }

  async updateContact(organizationId: string, actorUserId: string, id: string, body: Record<string, unknown>) {
    await this.getContact(organizationId, id);
    if (body.accountId) {
      await this.getAccount(organizationId, this.requiredString(body.accountId, 'accountId'));
    }
    const row = await this.prisma.contact.update({
      where: { id },
      data: {
        ...(body.accountId ? { accountId: this.requiredString(body.accountId, 'accountId') } : {}),
        ...(body.firstName !== undefined ? { firstName: this.requiredString(body.firstName, 'firstName') } : {}),
        ...(body.lastName !== undefined ? { lastName: this.requiredString(body.lastName, 'lastName') } : {}),
        ...(body.email !== undefined ? { email: this.requireEmail(body.email) } : {}),
        ...this.parseContactInput(body),
        updatedBy: actorUserId,
      },
      include: { account: true },
    });
    return this.toContact(row);
  }

  async archiveContact(organizationId: string, actorUserId: string, id: string) {
    await this.getContact(organizationId, id);
    await this.prisma.contact.update({
      where: { id },
      data: { deletedAt: new Date(), updatedBy: actorUserId },
    });
    return { ok: true };
  }

  async listLeads(
    organizationId: string,
    query: { q?: string; status?: string; page?: string; pageSize?: string },
  ) {
    const { page, pageSize, skip } = parsePage(query.page, query.pageSize);
    const status = this.optionalEnum(query.status, LEAD_STATUS_LIST, 'status');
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
              { companyName: { contains: query.q.trim(), mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.lead.count({ where }),
      this.prisma.lead.findMany({ where, orderBy: { updatedAt: 'desc' }, skip, take: pageSize }),
    ]);
    return { data: rows.map((row) => this.toLead(row)), pagination: paginationMeta(page, pageSize, total) };
  }

  async getLead(organizationId: string, id: string): Promise<LeadRecord> {
    const row = await this.prisma.lead.findFirst({ where: { id, organizationId, deletedAt: null } });
    if (!row) {
      throw notFound('Lead not found.');
    }
    return this.toLead(row);
  }

  async createLead(organizationId: string, actorUserId: string, body: Record<string, unknown>) {
    const row = await this.prisma.lead.create({
      data: {
        id: newId(),
        organizationId,
        firstName: this.requiredString(body.firstName, 'firstName'),
        lastName: this.requiredString(body.lastName, 'lastName'),
        email: this.requireEmail(body.email),
        ...this.parseLeadInput(body),
        ownerUserId: this.optionalString(body.ownerUserId) ?? actorUserId,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      },
    });
    return this.toLead(row);
  }

  async updateLead(organizationId: string, actorUserId: string, id: string, body: Record<string, unknown>) {
    await this.getLead(organizationId, id);
    const row = await this.prisma.lead.update({
      where: { id },
      data: {
        ...(body.firstName !== undefined ? { firstName: this.requiredString(body.firstName, 'firstName') } : {}),
        ...(body.lastName !== undefined ? { lastName: this.requiredString(body.lastName, 'lastName') } : {}),
        ...(body.email !== undefined ? { email: this.requireEmail(body.email) } : {}),
        ...this.parseLeadInput(body),
        updatedBy: actorUserId,
      },
    });
    return this.toLead(row);
  }

  async moveLead(organizationId: string, actorUserId: string, id: string, status: string | undefined) {
    const next = this.optionalEnum(status, LEAD_STATUS_LIST, 'status');
    if (!next) {
      throw validationError('status is required.');
    }
    if (next === LEAD_STATUSES.CONVERTED) {
      throw validationError('Use convert to move a lead to converted.');
    }
    const existing = await this.prisma.lead.findFirst({ where: { id, organizationId, deletedAt: null } });
    if (!existing) {
      throw notFound('Lead not found.');
    }
    if (existing.status === next) {
      return this.toLead(existing);
    }
    if (!LEAD_TRANSITIONS[existing.status].includes(next)) {
      throw validationError(`Cannot move lead from ${existing.status} to ${next}.`);
    }
    const row = await this.prisma.lead.update({
      where: { id },
      data: { status: next, updatedBy: actorUserId },
    });
    return this.toLead(row);
  }

  async convertLead(
    organizationId: string,
    actorUserId: string,
    id: string,
    body: Record<string, unknown>,
    permissions: string[],
  ): Promise<LeadConversionRecord> {
    const lead = await this.prisma.lead.findFirst({ where: { id, organizationId, deletedAt: null } });
    if (!lead) {
      throw notFound('Lead not found.');
    }
    if (lead.status === LEAD_STATUSES.CONVERTED && lead.convertedAccountId && lead.convertedContactId) {
      return {
        lead: this.toLead(lead),
        account: await this.getAccount(organizationId, lead.convertedAccountId),
        contact: await this.getContact(organizationId, lead.convertedContactId),
        opportunity: lead.convertedOpportunityId
          ? await this.getOpportunity(organizationId, lead.convertedOpportunityId, permissions)
          : null,
      };
    }
    if (lead.status !== LEAD_STATUSES.QUALIFIED) {
      throw validationError('Only qualified leads can be converted.');
    }
    await this.ensurePipeline(organizationId);
    const pipeline = await this.listPipeline(organizationId);
    const firstOpen = pipeline.find((stage) => stage.outcome === 'OPEN') ?? pipeline[0];
    if (!firstOpen) {
      throw validationError('No pipeline stages are configured.');
    }
    const createOpportunity = body.createOpportunity !== false;
    const accountId = newId();
    const contactId = newId();
    const opportunityId = createOpportunity ? newId() : null;
    await this.prisma.$transaction(async (tx) => {
      await tx.account.create({
        data: {
          id: accountId,
          organizationId,
          name: lead.companyName?.trim() || `${lead.firstName} ${lead.lastName}`,
          source: lead.source,
          ownerUserId: lead.ownerUserId ?? actorUserId,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        },
      });
      await tx.contact.create({
        data: {
          id: contactId,
          organizationId,
          accountId,
          firstName: lead.firstName,
          lastName: lead.lastName,
          email: lead.email,
          phone: lead.phone,
          title: lead.title,
          ownerUserId: lead.ownerUserId ?? actorUserId,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        },
      });
      if (opportunityId) {
        await tx.opportunity.create({
          data: {
            id: opportunityId,
            organizationId,
            accountId,
            name: this.optionalString(body.opportunityName) ?? `${lead.companyName ?? lead.lastName} opportunity`,
            stageKey: firstOpen.key,
            ownerUserId: lead.ownerUserId ?? actorUserId,
            createdBy: actorUserId,
            updatedBy: actorUserId,
            history: {
              create: { id: newId(), toStage: firstOpen.key, actorUserId },
            },
          },
        });
      }
      await tx.lead.update({
        where: { id },
        data: {
          status: 'CONVERTED',
          convertedAccountId: accountId,
          convertedContactId: contactId,
          convertedOpportunityId: opportunityId,
          convertedAt: new Date(),
          updatedBy: actorUserId,
        },
      });
    });
    await this.events.emit({
      organizationId,
      actorUserId,
      name: 'LeadConverted',
      resourceType: 'lead',
      resourceId: id,
    });
    return {
      lead: await this.getLead(organizationId, id),
      account: await this.getAccount(organizationId, accountId),
      contact: await this.getContact(organizationId, contactId),
      opportunity: opportunityId ? await this.getOpportunity(organizationId, opportunityId, permissions) : null,
    };
  }

  async listOpportunities(
    organizationId: string,
    permissions: string[],
    query: { q?: string; accountId?: string; stageKey?: string },
  ) {
    await this.ensurePipeline(organizationId);
    const rows = await this.prisma.opportunity.findMany({
      where: {
        organizationId,
        deletedAt: null,
        ...(query.accountId ? { accountId: query.accountId } : {}),
        ...(query.stageKey ? { stageKey: query.stageKey } : {}),
        ...(query.q?.trim()
          ? {
              OR: [
                { name: { contains: query.q.trim(), mode: 'insensitive' as const } },
                { account: { name: { contains: query.q.trim(), mode: 'insensitive' as const } } },
              ],
            }
          : {}),
      },
      include: opportunityInclude,
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((row) => this.toOpportunity(row, permissions));
  }

  async getOpportunity(organizationId: string, id: string, permissions: string[]): Promise<OpportunityRecord> {
    const row = await this.prisma.opportunity.findFirst({
      where: { id, organizationId, deletedAt: null },
      include: opportunityInclude,
    });
    if (!row) {
      throw notFound('Opportunity not found.');
    }
    return this.toOpportunity(row, permissions);
  }

  async createOpportunity(
    organizationId: string,
    actorUserId: string,
    permissions: string[],
    body: Record<string, unknown>,
  ) {
    const accountId = this.requiredString(body.accountId, 'accountId');
    await this.getAccount(organizationId, accountId);
    const pipeline = await this.listPipeline(organizationId);
    const stageKey =
      this.optionalString(body.stageKey) ??
      pipeline.find((stage) => stage.outcome === 'OPEN')?.key ??
      pipeline[0]?.key;
    if (!stageKey || !pipeline.some((stage) => stage.key === stageKey)) {
      throw validationError('Unknown opportunity stage.');
    }
    this.assertAmountAccess(body, permissions);
    const row = await this.prisma.opportunity.create({
      data: {
        id: newId(),
        organizationId,
        accountId,
        name: this.requiredString(body.name, 'name'),
        type: this.optionalEnum(body.type, OPPORTUNITY_TYPES, 'type') ?? 'NEW_BUSINESS',
        amount: this.optionalInt(body.amount) ?? null,
        currency: this.optionalString(body.currency) ?? null,
        probability: this.clampProbability(body.probability),
        expectedCloseDate: this.parseDate(body.expectedCloseDate) ?? null,
        stageKey,
        ownerUserId: this.optionalString(body.ownerUserId) ?? actorUserId,
        createdBy: actorUserId,
        updatedBy: actorUserId,
        history: { create: { id: newId(), toStage: stageKey, actorUserId } },
      },
      include: opportunityInclude,
    });
    return this.toOpportunity(row, permissions);
  }

  async updateOpportunity(
    organizationId: string,
    actorUserId: string,
    id: string,
    permissions: string[],
    body: Record<string, unknown>,
  ) {
    await this.getOpportunity(organizationId, id, permissions);
    this.assertAmountAccess(body, permissions);
    if (body.accountId) {
      await this.getAccount(organizationId, this.requiredString(body.accountId, 'accountId'));
    }
    const row = await this.prisma.opportunity.update({
      where: { id },
      data: {
        ...(body.accountId ? { accountId: this.requiredString(body.accountId, 'accountId') } : {}),
        ...(body.name !== undefined ? { name: this.requiredString(body.name, 'name') } : {}),
        ...(this.optionalEnum(body.type, OPPORTUNITY_TYPES, 'type')
          ? { type: this.optionalEnum(body.type, OPPORTUNITY_TYPES, 'type') }
          : {}),
        ...(body.amount !== undefined ? { amount: this.optionalInt(body.amount) ?? null } : {}),
        ...(body.currency !== undefined ? { currency: this.optionalString(body.currency) ?? null } : {}),
        ...(body.probability !== undefined ? { probability: this.clampProbability(body.probability) } : {}),
        ...(body.expectedCloseDate !== undefined
          ? { expectedCloseDate: this.parseDate(body.expectedCloseDate) ?? null }
          : {}),
        ...(body.lossReason !== undefined ? { lossReason: this.optionalString(body.lossReason) ?? null } : {}),
        updatedBy: actorUserId,
      },
      include: opportunityInclude,
    });
    return this.toOpportunity(row, permissions);
  }

  async moveOpportunity(
    organizationId: string,
    actorUserId: string,
    id: string,
    permissions: string[],
    stageKey: string | undefined,
    lossReason?: unknown,
  ) {
    if (!stageKey) {
      throw validationError('stageKey is required.');
    }
    const existing = await this.prisma.opportunity.findFirst({
      where: { id, organizationId, deletedAt: null },
    });
    if (!existing) {
      throw notFound('Opportunity not found.');
    }
    const pipeline = await this.listPipeline(organizationId);
    const stage = pipeline.find((item) => item.key === stageKey);
    if (!stage) {
      throw validationError('Unknown opportunity stage.');
    }
    if (existing.stageKey === stageKey) {
      return this.getOpportunity(organizationId, id, permissions);
    }
    if (stage.outcome === 'LOST' && !this.optionalString(lossReason) && !existing.lossReason) {
      throw validationError('lossReason is required when marking an opportunity lost.');
    }
    await this.prisma.$transaction([
      this.prisma.opportunity.update({
        where: { id },
        data: {
          stageKey,
          lossReason:
            stage.outcome === 'LOST'
              ? (this.optionalString(lossReason) ?? existing.lossReason)
              : existing.lossReason,
          closedAt: stage.outcome === 'OPEN' ? null : new Date(),
          updatedBy: actorUserId,
        },
      }),
      this.prisma.opportunityStageHistory.create({
        data: {
          id: newId(),
          opportunityId: id,
          fromStage: existing.stageKey,
          toStage: stageKey,
          actorUserId,
        },
      }),
    ]);
    await this.events.emit({
      organizationId,
      actorUserId,
      name: 'OpportunityStageChanged',
      resourceType: 'opportunity',
      resourceId: id,
    });
    if (stage.outcome === 'WON') {
      await this.events.emit({
        organizationId,
        actorUserId,
        name: 'OpportunityWon',
        resourceType: 'opportunity',
        resourceId: id,
      });
    }
    if (stage.outcome === 'LOST') {
      await this.events.emit({
        organizationId,
        actorUserId,
        name: 'OpportunityLost',
        resourceType: 'opportunity',
        resourceId: id,
      });
    }
    return this.getOpportunity(organizationId, id, permissions);
  }

  async forecast(organizationId: string, permissions: string[]): Promise<ForecastRecord> {
    const pipeline = await this.listPipeline(organizationId);
    const outcomeByKey = new Map(pipeline.map((stage) => [stage.key, stage.outcome]));
    const rows = await this.prisma.opportunity.findMany({
      where: { organizationId, deletedAt: null },
      include: opportunityInclude,
    });
    const open = rows.filter((row) => (outcomeByKey.get(row.stageKey) ?? 'OPEN') === 'OPEN');
    const won = rows.filter((row) => outcomeByKey.get(row.stageKey) === 'WON');
    const lost = rows.filter((row) => outcomeByKey.get(row.stageKey) === 'LOST');
    const sensitive = permissions.includes(PERMISSIONS.FORECAST_SENSITIVE);
    const soonCutoff = Date.now() + 30 * 86_400_000;
    const closingSoon = open.filter(
      (row) => row.expectedCloseDate && row.expectedCloseDate.getTime() <= soonCutoff,
    );
    const closedDecided = won.length + lost.length;
    const cycleDays = won
      .filter((row) => row.closedAt)
      .map((row) => (row.closedAt!.getTime() - row.createdAt.getTime()) / 86_400_000);
    return {
      openCount: open.length,
      wonCount: won.length,
      lostCount: lost.length,
      pipelineValue: sensitive ? open.reduce((sum, row) => sum + (row.amount ?? 0), 0) : null,
      weightedPipeline: sensitive
        ? open.reduce((sum, row) => sum + ((row.amount ?? 0) * row.probability) / 100, 0)
        : null,
      winRate: closedDecided ? Math.round((won.length / closedDecided) * 100) : null,
      averageDealSize: sensitive && won.length
        ? Math.round(won.reduce((sum, row) => sum + (row.amount ?? 0), 0) / won.length)
        : null,
      averageSalesCycleDays: cycleDays.length
        ? Math.round(cycleDays.reduce((sum, days) => sum + days, 0) / cycleDays.length)
        : null,
      closingSoon: closingSoon.map((row) => this.toOpportunity(row, permissions)),
    };
  }

  async listActivities(organizationId: string, subjectType: string | undefined, subjectId: string | undefined) {
    const type = this.optionalEnum(subjectType, SUBJECT_TYPES, 'subjectType');
    if (!type || !subjectId) {
      throw validationError('subjectType and subjectId are required.');
    }
    await this.assertSubject(organizationId, type, subjectId);
    const rows = await this.prisma.crmActivity.findMany({
      where: { organizationId, subjectType: type, subjectId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => this.toActivity(row));
  }

  async createActivity(organizationId: string, actorUserId: string, body: Record<string, unknown>) {
    const subjectType = this.optionalEnum(body.subjectType, SUBJECT_TYPES, 'subjectType');
    const subjectId = this.requiredString(body.subjectId, 'subjectId');
    if (!subjectType) {
      throw validationError('subjectType is required.');
    }
    await this.assertSubject(organizationId, subjectType, subjectId);
    const row = await this.prisma.crmActivity.create({
      data: {
        id: newId(),
        organizationId,
        subjectType,
        subjectId,
        type: this.optionalEnum(body.type, ACTIVITY_TYPES, 'type') ?? 'NOTE',
        title: this.requiredString(body.title, 'title'),
        body: this.optionalString(body.body) ?? null,
        dueAt: this.parseDate(body.dueAt) ?? null,
        createdBy: actorUserId,
      },
    });
    return this.toActivity(row);
  }

  async completeActivity(organizationId: string, id: string) {
    const existing = await this.prisma.crmActivity.findFirst({ where: { id, organizationId } });
    if (!existing) {
      throw notFound('Activity not found.');
    }
    const row = await this.prisma.crmActivity.update({
      where: { id },
      data: { completedAt: existing.completedAt ?? new Date() },
    });
    return this.toActivity(row);
  }

  private async assertSubject(organizationId: string, type: CrmSubjectType, id: string) {
    if (type === 'ACCOUNT') {
      await this.getAccount(organizationId, id);
      return;
    }
    if (type === 'CONTACT') {
      await this.getContact(organizationId, id);
      return;
    }
    if (type === 'LEAD') {
      await this.getLead(organizationId, id);
      return;
    }
    await this.getOpportunity(organizationId, id, [PERMISSIONS.OPPORTUNITIES_READ]);
  }

  private parseAccountInput(body: Record<string, unknown>) {
    return {
      ...(body.website !== undefined ? { website: this.optionalString(body.website) ?? null } : {}),
      ...(body.industry !== undefined ? { industry: this.optionalString(body.industry) ?? null } : {}),
      ...(body.size !== undefined ? { size: this.optionalString(body.size) ?? null } : {}),
      ...(body.country !== undefined ? { country: this.optionalString(body.country) ?? null } : {}),
      ...(this.optionalEnum(body.status, ACCOUNT_STATUSES, 'status')
        ? { status: this.optionalEnum(body.status, ACCOUNT_STATUSES, 'status') }
        : {}),
      ...(body.source !== undefined ? { source: this.optionalString(body.source) ?? null } : {}),
      ...(body.notes !== undefined ? { notes: this.optionalString(body.notes) ?? null } : {}),
    };
  }

  private parseContactInput(body: Record<string, unknown>) {
    return {
      ...(body.phone !== undefined ? { phone: this.optionalString(body.phone) ?? null } : {}),
      ...(body.title !== undefined ? { title: this.optionalString(body.title) ?? null } : {}),
      ...(body.linkedinUrl !== undefined ? { linkedinUrl: this.optionalString(body.linkedinUrl) ?? null } : {}),
      ...(this.optionalEnum(body.status, CONTACT_STATUSES, 'status')
        ? { status: this.optionalEnum(body.status, CONTACT_STATUSES, 'status') }
        : {}),
      ...(body.notes !== undefined ? { notes: this.optionalString(body.notes) ?? null } : {}),
    };
  }

  private parseLeadInput(body: Record<string, unknown>) {
    return {
      ...(body.phone !== undefined ? { phone: this.optionalString(body.phone) ?? null } : {}),
      ...(body.companyName !== undefined ? { companyName: this.optionalString(body.companyName) ?? null } : {}),
      ...(body.title !== undefined ? { title: this.optionalString(body.title) ?? null } : {}),
      ...(body.source !== undefined ? { source: this.optionalString(body.source) ?? null } : {}),
      ...(body.notes !== undefined ? { notes: this.optionalString(body.notes) ?? null } : {}),
    };
  }

  private assertAmountAccess(body: Record<string, unknown>, permissions: string[]) {
    if (body.amount !== undefined && !permissions.includes(PERMISSIONS.FORECAST_SENSITIVE)) {
      throw forbidden('Deal amounts are restricted.');
    }
  }

  private toStage(row: {
    key: string;
    name: string;
    sortOrder: number;
    rail: string;
    outcome: OpportunityOutcome;
  }): OpportunityStageRecord {
    return {
      key: row.key,
      name: row.name,
      sortOrder: row.sortOrder,
      rail: row.rail as SubmissionRail,
      outcome: row.outcome,
    };
  }

  private toAccount(row: {
    id: string;
    name: string;
    website: string | null;
    industry: string | null;
    size: string | null;
    country: string | null;
    status: string;
    ownerUserId: string | null;
    source: string | null;
    notes: string | null;
    updatedAt: Date;
  }): AccountRecord {
    return {
      id: row.id,
      name: row.name,
      website: row.website,
      industry: row.industry,
      size: row.size,
      country: row.country,
      status: row.status,
      ownerUserId: row.ownerUserId,
      source: row.source,
      notes: row.notes,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toContact(row: {
    id: string;
    accountId: string;
    firstName: string;
    lastName: string;
    email: string;
    phone: string | null;
    title: string | null;
    linkedinUrl: string | null;
    status: string;
    ownerUserId: string | null;
    notes: string | null;
    updatedAt: Date;
    account: { name: string };
  }): ContactRecord {
    return {
      id: row.id,
      accountId: row.accountId,
      accountName: row.account.name,
      firstName: row.firstName,
      lastName: row.lastName,
      email: row.email,
      phone: row.phone,
      title: row.title,
      linkedinUrl: row.linkedinUrl,
      status: row.status,
      ownerUserId: row.ownerUserId,
      notes: row.notes,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toLead(row: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    phone: string | null;
    companyName: string | null;
    title: string | null;
    status: string;
    ownerUserId: string | null;
    source: string | null;
    notes: string | null;
    convertedAccountId: string | null;
    convertedContactId: string | null;
    convertedOpportunityId: string | null;
    convertedAt: Date | null;
    updatedAt: Date;
  }): LeadRecord {
    return {
      id: row.id,
      firstName: row.firstName,
      lastName: row.lastName,
      email: row.email,
      phone: row.phone,
      companyName: row.companyName,
      title: row.title,
      status: row.status,
      ownerUserId: row.ownerUserId,
      source: row.source,
      notes: row.notes,
      convertedAccountId: row.convertedAccountId,
      convertedContactId: row.convertedContactId,
      convertedOpportunityId: row.convertedOpportunityId,
      convertedAt: row.convertedAt ? row.convertedAt.toISOString() : null,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toOpportunity(
    row: {
      id: string;
      accountId: string;
      name: string;
      type: string;
      amount: number | null;
      currency: string | null;
      probability: number;
      expectedCloseDate: Date | null;
      stageKey: string;
      ownerUserId: string | null;
      lossReason: string | null;
      closedAt: Date | null;
      updatedAt: Date;
      account: { name: string };
    },
    permissions: string[],
  ): OpportunityRecord {
    const sensitive = permissions.includes(PERMISSIONS.FORECAST_SENSITIVE);
    return {
      id: row.id,
      accountId: row.accountId,
      accountName: row.account.name,
      name: row.name,
      type: row.type,
      amount: sensitive ? row.amount : null,
      currency: sensitive ? row.currency : null,
      probability: row.probability,
      expectedCloseDate: this.isoDate(row.expectedCloseDate),
      stageKey: row.stageKey,
      ownerUserId: row.ownerUserId,
      lossReason: row.lossReason,
      closedAt: row.closedAt ? row.closedAt.toISOString() : null,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toActivity(row: {
    id: string;
    subjectType: string;
    subjectId: string;
    type: string;
    title: string;
    body: string | null;
    dueAt: Date | null;
    completedAt: Date | null;
    createdAt: Date;
  }): CrmActivityRecord {
    return {
      id: row.id,
      subjectType: row.subjectType,
      subjectId: row.subjectId,
      type: row.type,
      title: row.title,
      body: row.body,
      dueAt: row.dueAt ? row.dueAt.toISOString() : null,
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };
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

  private clampProbability(value: unknown) {
    if (value === undefined || value === null || value === '') {
      return 20;
    }
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 100) {
      throw validationError('probability must be an integer from 0 to 100.');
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
