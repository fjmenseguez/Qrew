import { Inject, Injectable } from '@nestjs/common';
import {
  DEFAULT_OPPORTUNITY_STAGES,
  LEAD_STATUSES,
  PERMISSIONS,
  type AccountContractAdmin,
  type AccountRecord,
  type AccountSummaryResponse,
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
import {
  columnClauses,
  insensitiveContains,
  orderByField,
  paginationMeta,
  parseListQuery,
} from '../../common/pagination.js';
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
    query: Record<string, string | undefined>,
  ) {
    const list = parseListQuery(query);
    const status = this.optionalEnum(query.status, ACCOUNT_STATUSES, 'status');
    const extras = columnClauses(list.columns, {
      name: (value) => ({ name: insensitiveContains(value) }),
      industry: (value) => ({ industry: insensitiveContains(value) }),
      status: (value) => (ACCOUNT_STATUSES.includes(value as (typeof ACCOUNT_STATUSES)[number]) ? { status: value } : null),
    });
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
      ...(extras.length > 0 ? { AND: extras } : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.account.count({ where }),
      this.prisma.account.findMany({
        where,
        orderBy: orderByField(list.sort, list.order, ['name', 'industry', 'status', 'updatedAt'], {
          updatedAt: 'desc',
        }),
        skip: list.skip,
        take: list.pageSize,
      }),
    ]);
    return {
      data: rows.map((row) => this.toAccount(row)),
      pagination: paginationMeta(list.page, list.pageSize, total),
    };
  }

  async getAccount(organizationId: string, id: string): Promise<AccountRecord> {
    const row = await this.prisma.account.findFirst({ where: { id, organizationId, deletedAt: null } });
    if (!row) {
      throw notFound('Account not found.');
    }
    return this.toAccount(row);
  }

  async getAccountSummary(
    organizationId: string,
    id: string,
    enabledModules: string[],
    permissions: string[] = [],
  ): Promise<AccountSummaryResponse> {
    await this.getAccount(organizationId, id);

    const hasPerm = (p: string) => permissions.includes(p);
    const canReadOpps = hasPerm(PERMISSIONS.OPPORTUNITIES_READ);
    const canReadContacts = hasPerm(PERMISSIONS.CONTACTS_READ);
    const canReadDelivery = enabledModules.includes('delivery') && hasPerm(PERMISSIONS.DELIVERY_READ);
    const hasRecruiting = enabledModules.includes('recruiting');
    const canReadJobs = hasRecruiting && hasPerm(PERMISSIONS.JOBS_READ);
    const canReadApplicants =
      hasRecruiting && hasPerm(PERMISSIONS.SUBMISSIONS_READ) && hasPerm(PERMISSIONS.CANDIDATES_READ);
    const canReadInterviews =
      hasRecruiting && hasPerm(PERMISSIONS.INTERVIEWS_READ) && hasPerm(PERMISSIONS.CANDIDATES_READ);
    const canReadPlacements =
      hasRecruiting && hasPerm(PERMISSIONS.OFFERS_READ) && hasPerm(PERMISSIONS.CANDIDATES_READ);
    const canReadSensitivePay = hasPerm(PERMISSIONS.OFFERS_SENSITIVE);

    const yearStart = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1));
    const [opportunities, contactsCount, historyRows, projects] = await Promise.all([
      canReadOpps
        ? this.prisma.opportunity.findMany({
            where: { organizationId, accountId: id, deletedAt: null },
            select: { amount: true, stageKey: true, expectedCloseDate: true, updatedAt: true },
          })
        : Promise.resolve([]),
      canReadContacts
        ? this.prisma.contact.count({ where: { organizationId, accountId: id, deletedAt: null } })
        : Promise.resolve(0),
      this.prisma.auditLog.findMany({
        where: { organizationId, resourceType: 'account', resourceId: id },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: { id: true, action: true, actorUserId: true, createdAt: true },
      }),
      canReadDelivery
        ? this.prisma.deliveryProject.findMany({
            where: { organizationId, accountId: id, deletedAt: null },
            orderBy: { updatedAt: 'desc' },
            select: { id: true, name: true, status: true, startDate: true, endDate: true },
          })
        : Promise.resolve([]),
    ]);

    const wonStages = await this.prisma.opportunityPipelineStage.findMany({
      where: { organizationId, outcome: 'WON' },
      select: { key: true },
    });
    const wonKeys = new Set(wonStages.map((s) => s.key));

    let combinedAmount = 0;
    let wonCount = 0;
    let combinedWonAmount = 0;
    let wonThisYearAmount = 0;
    let firstClosedWonAt: Date | null = null;

    for (const opp of opportunities) {
      const amount = opp.amount ? Number(opp.amount) : 0;
      combinedAmount += amount;
      if (wonKeys.has(opp.stageKey)) {
        wonCount += 1;
        combinedWonAmount += amount;
        const closedAt = opp.expectedCloseDate ?? opp.updatedAt;
        if (closedAt >= yearStart) {
          wonThisYearAmount += amount;
        }
        if (!firstClosedWonAt || closedAt < firstClosedWonAt) {
          firstClosedWonAt = closedAt;
        }
      }
    }

    let openJobsCount = 0;
    let closedJobsCount = 0;
    let submissions: AccountSummaryResponse['submissions'] = [];
    let interviews: AccountSummaryResponse['interviews'] = [];
    let placements: AccountSummaryResponse['placements'] = [];

    if (canReadJobs || canReadApplicants || canReadInterviews || canReadPlacements) {
      const accountJobs = await this.prisma.job.findMany({
        where: { organizationId, accountId: id, deletedAt: null },
        select: { id: true, title: true, status: true },
      });
      const jobIds = accountJobs.map((j) => j.id);
      const jobTitleById = new Map(accountJobs.map((j) => [j.id, j.title]));
      if (canReadJobs) {
        openJobsCount = accountJobs.filter(
          (j) => j.status === 'OPEN' || j.status === 'DRAFT' || j.status === 'ON_HOLD',
        ).length;
        closedJobsCount = accountJobs.filter((j) => j.status === 'CLOSED').length;
      }

      if (jobIds.length > 0) {
        const [subRows, intRows, placementRows] = await Promise.all([
          canReadApplicants
            ? this.prisma.submission.findMany({
                where: { organizationId, jobId: { in: jobIds } },
                orderBy: { createdAt: 'desc' },
                take: 100,
                include: {
                  candidate: { select: { firstName: true, lastName: true } },
                  job: { select: { title: true } },
                },
              })
            : Promise.resolve([]),
          canReadInterviews
            ? this.prisma.interview.findMany({
                where: { organizationId, submission: { jobId: { in: jobIds } } },
                orderBy: { scheduledAt: 'desc' },
                take: 100,
                include: {
                  submission: {
                    select: {
                      candidateId: true,
                      jobId: true,
                      candidate: { select: { firstName: true, lastName: true } },
                      job: { select: { title: true } },
                    },
                  },
                },
              })
            : Promise.resolve([]),
          canReadPlacements
            ? this.prisma.placement.findMany({
                where: { organizationId, jobId: { in: jobIds } },
                orderBy: { startDate: 'desc' },
                take: 100,
                select: {
                  id: true,
                  candidateId: true,
                  jobId: true,
                  offerId: true,
                  startDate: true,
                  endDate: true,
                },
              })
            : Promise.resolve([]),
        ]);

        const offerIds = [...new Set(placementRows.map((p) => p.offerId).filter((v): v is string => Boolean(v)))];
        const placementCandidateIds = [...new Set(placementRows.map((p) => p.candidateId))];
        const [offerRows, placementCandidates] = await Promise.all([
          offerIds.length > 0
            ? this.prisma.offer.findMany({
                where: { id: { in: offerIds } },
                select: { id: true, compensationAmount: true, compensationCurrency: true },
              })
            : Promise.resolve([]),
          placementCandidateIds.length > 0
            ? this.prisma.candidate.findMany({
                where: { id: { in: placementCandidateIds } },
                select: { id: true, firstName: true, lastName: true },
              })
            : Promise.resolve([]),
        ]);
        const offerById = new Map(offerRows.map((o) => [o.id, o]));
        const candidateNameById = new Map(
          placementCandidates.map((c) => [c.id, `${c.firstName} ${c.lastName}`.trim()]),
        );
        const today = new Date();

        submissions = subRows.map((s) => ({
          id: s.id,
          candidateId: s.candidateId,
          candidateName: `${s.candidate.firstName} ${s.candidate.lastName}`.trim(),
          jobId: s.jobId,
          jobTitle: s.job.title,
          stageKey: s.stageKey,
          createdAt: s.createdAt.toISOString(),
        }));

        interviews = intRows.map((iv) => ({
          id: iv.id,
          candidateId: iv.submission.candidateId,
          candidateName: `${iv.submission.candidate.firstName} ${iv.submission.candidate.lastName}`.trim(),
          jobId: iv.submission.jobId,
          jobTitle: iv.submission.job.title,
          scheduledAt: iv.scheduledAt.toISOString(),
          status: iv.status,
        }));

        placements = placementRows.map((p) => {
          const offer = p.offerId ? offerById.get(p.offerId) : undefined;
          const isActive = !p.endDate || p.endDate >= today;
          return {
            id: p.id,
            candidateId: p.candidateId,
            candidateName: candidateNameById.get(p.candidateId) ?? 'Candidate',
            jobId: p.jobId,
            jobTitle: jobTitleById.get(p.jobId) ?? 'Job',
            startDate: p.startDate ? p.startDate.toISOString().slice(0, 10) : null,
            endDate: p.endDate ? p.endDate.toISOString().slice(0, 10) : null,
            status: isActive ? 'ACTIVE' : 'ENDED',
            billRate: canReadSensitivePay && offer?.compensationAmount ? Number(offer.compensationAmount) : null,
            currency: canReadSensitivePay ? (offer?.compensationCurrency ?? null) : null,
          };
        });
      }
    }

    const activePlacements = placements.filter((p) => p.status === 'ACTIVE').length;
    const actorIds = [...new Set(historyRows.map((h) => h.actorUserId).filter((v): v is string => Boolean(v)))];
    const actorUsers =
      actorIds.length > 0
        ? await this.prisma.user.findMany({
            where: { id: { in: actorIds } },
            select: { id: true, name: true },
          })
        : [];
    const actorNameById = new Map(actorUsers.map((u) => [u.id, u.name]));

    return {
      opportunitySummary: {
        opportunityCount: opportunities.length,
        combinedAmount,
        wonCount,
        combinedWonAmount,
        wonThisYearAmount,
        firstClosedWonAt: firstClosedWonAt ? firstClosedWonAt.toISOString().slice(0, 10) : null,
      },
      counts: {
        contacts: contactsCount,
        openJobs: openJobsCount,
        closedJobs: closedJobsCount,
        applicants: submissions.length,
        interviews: interviews.length,
        activePlacements,
        totalPlacements: placements.length,
        projects: projects.length,
      },
      history: historyRows.map((h) => ({
        id: h.id,
        action: h.action,
        actorName: h.actorUserId ? (actorNameById.get(h.actorUserId) ?? null) : null,
        createdAt: h.createdAt.toISOString(),
      })),
      submissions,
      interviews,
      placements,
      projects: projects.map((p) => ({
        id: p.id,
        name: p.name,
        status: p.status,
        startDate: p.startDate ? p.startDate.toISOString().slice(0, 10) : null,
        endDate: p.endDate ? p.endDate.toISOString().slice(0, 10) : null,
      })),
    };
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
    query: Record<string, string | undefined>,
  ) {
    const list = parseListQuery(query);
    const extras = columnClauses(list.columns, {
      name: (value) => ({
        OR: [{ firstName: insensitiveContains(value) }, { lastName: insensitiveContains(value) }],
      }),
      account: (value) => ({ account: { name: insensitiveContains(value) } }),
      title: (value) => ({ title: insensitiveContains(value) }),
    });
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
      ...(extras.length > 0 ? { AND: extras } : {}),
    };
    const orderBy =
      list.sort === 'account' && list.order
        ? { account: { name: list.order } }
        : list.sort === 'name' && list.order
          ? { lastName: list.order }
          : orderByField(list.sort, list.order, ['title', 'email', 'updatedAt'], { updatedAt: 'desc' });
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.contact.count({ where }),
      this.prisma.contact.findMany({
        where,
        include: { account: true },
        orderBy,
        skip: list.skip,
        take: list.pageSize,
      }),
    ]);
    return {
      data: rows.map((row) => this.toContact(row)),
      pagination: paginationMeta(list.page, list.pageSize, total),
    };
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
    query: Record<string, string | undefined>,
  ) {
    const list = parseListQuery(query);
    const status = this.optionalEnum(query.status, LEAD_STATUS_LIST, 'status');
    const extras = columnClauses(list.columns, {
      name: (value) => ({
        OR: [{ firstName: insensitiveContains(value) }, { lastName: insensitiveContains(value) }],
      }),
      company: (value) => ({ companyName: insensitiveContains(value) }),
      status: (value) =>
        LEAD_STATUS_LIST.includes(value as (typeof LEAD_STATUS_LIST)[number]) ? { status: value } : null,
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
              { companyName: { contains: query.q.trim(), mode: 'insensitive' as const } },
            ],
          }
        : {}),
      ...(extras.length > 0 ? { AND: extras } : {}),
    };
    const orderBy =
      list.sort === 'name' && list.order
        ? { lastName: list.order }
        : list.sort === 'company' && list.order
          ? { companyName: list.order }
          : orderByField(list.sort, list.order, ['status', 'updatedAt'], { updatedAt: 'desc' });
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.lead.count({ where }),
      this.prisma.lead.findMany({
        where,
        orderBy,
        skip: list.skip,
        take: list.pageSize,
      }),
    ]);
    return {
      data: rows.map((row) => this.toLead(row)),
      pagination: paginationMeta(list.page, list.pageSize, total),
    };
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
    query: Record<string, string | undefined>,
  ) {
    await this.ensurePipeline(organizationId);
    const list = parseListQuery(query);
    const extras = columnClauses(list.columns, {
      name: (value) => ({ name: insensitiveContains(value) }),
      account: (value) => ({ account: { name: insensitiveContains(value) } }),
      amount: (value) => {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? { amount: { equals: parsed } } : null;
      },
      stage: (value) => ({ stageKey: insensitiveContains(value) }),
    });
    const where = {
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
      ...(extras.length > 0 ? { AND: extras } : {}),
    };
    const orderBy =
      list.sort === 'account' && list.order
        ? { account: { name: list.order } }
        : list.sort === 'stage' && list.order
          ? { stageKey: list.order }
          : orderByField(list.sort, list.order, ['name', 'amount', 'updatedAt'], { updatedAt: 'desc' });
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.opportunity.count({ where }),
      this.prisma.opportunity.findMany({
        where,
        include: opportunityInclude,
        orderBy,
        skip: list.skip,
        take: list.pageSize,
      }),
    ]);
    return {
      data: rows.map((row) => this.toOpportunity(row, permissions)),
      pagination: paginationMeta(list.page, list.pageSize, total),
    };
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
    const parseOptNum = (v: unknown) => {
      if (v === null || v === '') {
        return null;
      }
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };
    const parseOptInt = (v: unknown) => {
      const n = parseOptNum(v);
      return n === null ? null : Math.round(n);
    };
    return {
      ...(body.shortName !== undefined ? { shortName: this.optionalString(body.shortName) ?? null } : {}),
      ...(body.accountCode !== undefined ? { accountCode: this.optionalString(body.accountCode) ?? null } : {}),
      ...(body.parentAccountId !== undefined ? { parentAccountId: this.optionalString(body.parentAccountId) ?? null } : {}),
      ...(body.website !== undefined ? { website: this.optionalString(body.website) ?? null } : {}),
      ...(body.domainName !== undefined ? { domainName: this.optionalString(body.domainName) ?? null } : {}),
      ...(body.phone !== undefined ? { phone: this.optionalString(body.phone) ?? null } : {}),
      ...(body.industry !== undefined ? { industry: this.optionalString(body.industry) ?? null } : {}),
      ...(body.size !== undefined ? { size: this.optionalString(body.size) ?? null } : {}),
      ...(body.country !== undefined ? { country: this.optionalString(body.country) ?? null } : {}),
      ...(body.salesRegion !== undefined ? { salesRegion: this.optionalString(body.salesRegion) ?? null } : {}),
      ...(body.accountType !== undefined ? { accountType: this.optionalString(body.accountType) ?? null } : {}),
      ...(body.clientStatus !== undefined ? { clientStatus: this.optionalString(body.clientStatus) ?? null } : {}),
      ...(body.billingAddress !== undefined ? { billingAddress: this.optionalString(body.billingAddress) ?? null } : {}),
      ...(body.annualRevenue !== undefined ? { annualRevenue: parseOptNum(body.annualRevenue) } : {}),
      ...(body.employeeCount !== undefined ? { employeeCount: parseOptInt(body.employeeCount) } : {}),
      ...(body.competitor !== undefined ? { competitor: this.optionalString(body.competitor) ?? null } : {}),
      ...(body.resourceTableLink !== undefined ? { resourceTableLink: this.optionalString(body.resourceTableLink) ?? null } : {}),
      ...(body.ownerUserId !== undefined ? { ownerUserId: this.optionalString(body.ownerUserId) ?? null } : {}),
      ...(body.accountManagerUserId !== undefined
        ? { accountManagerUserId: this.optionalString(body.accountManagerUserId) ?? null }
        : {}),
      ...(this.optionalEnum(body.status, ACCOUNT_STATUSES, 'status')
        ? { status: this.optionalEnum(body.status, ACCOUNT_STATUSES, 'status') }
        : {}),
      ...(body.source !== undefined ? { source: this.optionalString(body.source) ?? null } : {}),
      ...(body.leadChannel !== undefined ? { leadChannel: this.optionalString(body.leadChannel) ?? null } : {}),
      ...(body.sdrUserId !== undefined ? { sdrUserId: this.optionalString(body.sdrUserId) ?? null } : {}),
      ...(body.prospectingCampaign !== undefined
        ? { prospectingCampaign: this.optionalString(body.prospectingCampaign) ?? null }
        : {}),
      ...(body.referringEmployee !== undefined
        ? { referringEmployee: this.optionalString(body.referringEmployee) ?? null }
        : {}),
      ...(body.contractAdmin !== undefined
        ? { contractAdmin: (body.contractAdmin ?? null) as never }
        : {}),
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
    shortName?: string | null;
    accountCode?: string | null;
    parentAccountId?: string | null;
    website: string | null;
    domainName?: string | null;
    phone?: string | null;
    industry: string | null;
    size: string | null;
    country: string | null;
    salesRegion?: string | null;
    accountType?: string | null;
    clientStatus?: string | null;
    billingAddress?: string | null;
    annualRevenue?: unknown;
    employeeCount?: number | null;
    competitor?: string | null;
    resourceTableLink?: string | null;
    status: string;
    ownerUserId: string | null;
    accountManagerUserId?: string | null;
    source: string | null;
    leadChannel?: string | null;
    sdrUserId?: string | null;
    prospectingCampaign?: string | null;
    referringEmployee?: string | null;
    contractAdmin?: unknown;
    notes: string | null;
    updatedAt: Date;
  }): AccountRecord {
    return {
      id: row.id,
      name: row.name,
      shortName: row.shortName ?? null,
      accountCode: row.accountCode ?? null,
      parentAccountId: row.parentAccountId ?? null,
      website: row.website,
      domainName: row.domainName ?? null,
      phone: row.phone ?? null,
      industry: row.industry,
      size: row.size,
      country: row.country,
      salesRegion: row.salesRegion ?? null,
      accountType: row.accountType ?? null,
      clientStatus: row.clientStatus ?? null,
      billingAddress: row.billingAddress ?? null,
      annualRevenue: row.annualRevenue != null ? Number(row.annualRevenue) : null,
      employeeCount: row.employeeCount ?? null,
      competitor: row.competitor ?? null,
      resourceTableLink: row.resourceTableLink ?? null,
      status: row.status,
      ownerUserId: row.ownerUserId,
      accountManagerUserId: row.accountManagerUserId ?? null,
      source: row.source,
      leadChannel: row.leadChannel ?? null,
      sdrUserId: row.sdrUserId ?? null,
      prospectingCampaign: row.prospectingCampaign ?? null,
      referringEmployee: row.referringEmployee ?? null,
      contractAdmin: (row.contractAdmin as AccountContractAdmin | null) ?? null,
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
