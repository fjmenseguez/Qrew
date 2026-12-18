import { Inject, Injectable } from '@nestjs/common';
import {
  ANALYTICS_SOURCES,
  FEATURE_KEYS,
  MODULE_KEYS,
  PERMISSIONS,
  type AnalyticsDashboard,
  type AnalyticsExportDownload,
  type AnalyticsExportRecord,
  type AnalyticsMetricDefinition,
  type AnalyticsMetricValue,
  type AnalyticsSavedReportRecord,
  type AnalyticsSnapshot,
} from '@qrew/types';
import { featureNotEnabled, moduleNotEnabled, notFound, validationError } from '../../common/app.exception.js';
import { newId } from '../../common/ids.js';
import type { Prisma } from '../../infrastructure/prisma-client.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { DomainEventService } from '../events/domain-event.service.js';
import { FinanceService } from '../finance/finance.service.js';

const SOURCE_MODULE: Record<string, string> = {
  [ANALYTICS_SOURCES.RECRUITING]: MODULE_KEYS.RECRUITING,
  [ANALYTICS_SOURCES.CRM]: MODULE_KEYS.CRM,
  [ANALYTICS_SOURCES.TALENT]: MODULE_KEYS.TALENT,
  [ANALYTICS_SOURCES.STAFFING]: MODULE_KEYS.STAFFING,
  [ANALYTICS_SOURCES.DELIVERY]: MODULE_KEYS.DELIVERY,
  [ANALYTICS_SOURCES.FINANCE]: MODULE_KEYS.FINANCE,
};

const SOURCES = Object.values(ANALYTICS_SOURCES);

export const ANALYTICS_DEFINITIONS: AnalyticsMetricDefinition[] = [
  {
    key: 'time_to_hire_days',
    source: ANALYTICS_SOURCES.RECRUITING,
    name: 'Time to hire',
    definition: 'Average calendar days from submission created to placement created.',
  },
  {
    key: 'candidates_per_job',
    source: ANALYTICS_SOURCES.RECRUITING,
    name: 'Candidates per job',
    definition: 'Active candidates divided by open jobs.',
  },
  {
    key: 'submission_to_interview_rate',
    source: ANALYTICS_SOURCES.RECRUITING,
    name: 'Submission to interview',
    definition: 'Share of submissions that have at least one interview.',
  },
  {
    key: 'interview_to_offer_rate',
    source: ANALYTICS_SOURCES.RECRUITING,
    name: 'Interview to offer',
    definition: 'Offers created divided by submissions that reached interview.',
  },
  {
    key: 'offer_acceptance_rate',
    source: ANALYTICS_SOURCES.RECRUITING,
    name: 'Offer acceptance',
    definition: 'Accepted offers divided by accepted plus declined offers.',
  },
  {
    key: 'recruiter_activity',
    source: ANALYTICS_SOURCES.RECRUITING,
    name: 'Recruiter activity',
    definition: 'Submission count grouped by owner user.',
  },
  {
    key: 'pipeline_value',
    source: ANALYTICS_SOURCES.CRM,
    name: 'Pipeline',
    definition: 'Sum of open opportunity amounts. Hidden without crm.forecast.sensitive.',
  },
  {
    key: 'weighted_pipeline',
    source: ANALYTICS_SOURCES.CRM,
    name: 'Weighted pipeline',
    definition: 'Sum of open amount × probability. Hidden without crm.forecast.sensitive.',
  },
  {
    key: 'win_rate',
    source: ANALYTICS_SOURCES.CRM,
    name: 'Win rate',
    definition: 'Won opportunities divided by won plus lost.',
  },
  {
    key: 'sales_cycle_days',
    source: ANALYTICS_SOURCES.CRM,
    name: 'Sales cycle',
    definition: 'Average days from opportunity created to closed for won deals.',
  },
  {
    key: 'forecast_open_count',
    source: ANALYTICS_SOURCES.CRM,
    name: 'Open deals',
    definition: 'Count of opportunities still in an OPEN pipeline stage.',
  },
  {
    key: 'skill_count',
    source: ANALYTICS_SOURCES.TALENT,
    name: 'Distinct skills',
    definition: 'Unique skills currently attached to active talent profiles.',
  },
  {
    key: 'skill_gap_count',
    source: ANALYTICS_SOURCES.TALENT,
    name: 'Skill gaps',
    definition: 'Skills held by only one active person.',
  },
  {
    key: 'seniority_bands',
    source: ANALYTICS_SOURCES.TALENT,
    name: 'Seniority bands',
    definition: 'Count of distinct seniority values on active people.',
  },
  {
    key: 'certification_count',
    source: ANALYTICS_SOURCES.TALENT,
    name: 'Certifications',
    definition: 'Active (not soft-deleted) certifications.',
  },
  {
    key: 'expiring_certs_90d',
    source: ANALYTICS_SOURCES.TALENT,
    name: 'Certs expiring',
    definition: 'Certifications expiring within 90 days.',
  },
  {
    key: 'performance_completed',
    source: ANALYTICS_SOURCES.TALENT,
    name: 'Completed reviews',
    definition: 'Completed performance reviews. Shown only with talent.performance.',
  },
  {
    key: 'utilization_percent',
    source: ANALYTICS_SOURCES.STAFFING,
    name: 'Utilization',
    definition: 'Average active allocation percent across talent with an availability row.',
  },
  {
    key: 'bench_count',
    source: ANALYTICS_SOURCES.STAFFING,
    name: 'Bench',
    definition: 'Talent marked BENCH.',
  },
  {
    key: 'upcoming_available',
    source: ANALYTICS_SOURCES.STAFFING,
    name: 'Upcoming available',
    definition: 'AVAILABLE talent whose availableFrom is within 30 days or already open.',
  },
  {
    key: 'demand_roles',
    source: ANALYTICS_SOURCES.STAFFING,
    name: 'Open demand',
    definition: 'Sum of roleCount on OPEN staffing requests.',
  },
  {
    key: 'capacity_headcount',
    source: ANALYTICS_SOURCES.STAFFING,
    name: 'Capacity',
    definition: 'Active talent profiles available for staffing.',
  },
  {
    key: 'active_projects',
    source: ANALYTICS_SOURCES.DELIVERY,
    name: 'Active projects',
    definition: 'Delivery projects in ACTIVE status.',
  },
  {
    key: 'health_red_count',
    source: ANALYTICS_SOURCES.DELIVERY,
    name: 'Red health',
    definition: 'Active projects whose latest snapshot has any RED dimension.',
  },
  {
    key: 'allocated_fte',
    source: ANALYTICS_SOURCES.DELIVERY,
    name: 'Allocated FTE',
    definition: 'Sum of active allocation percent ÷ 100.',
  },
  {
    key: 'delivery_utilization',
    source: ANALYTICS_SOURCES.DELIVERY,
    name: 'Allocation utilization',
    definition: 'Allocated FTE divided by distinct project members.',
  },
  {
    key: 'revenue_cents',
    source: ANALYTICS_SOURCES.FINANCE,
    name: 'Revenue',
    definition: 'Approved billable timesheet actuals in cents. Hidden without finance.margin.read.',
  },
  {
    key: 'cost_cents',
    source: ANALYTICS_SOURCES.FINANCE,
    name: 'Cost',
    definition: 'Approved billable timesheet cost in cents. Hidden without finance.margin.read.',
  },
  {
    key: 'margin_cents',
    source: ANALYTICS_SOURCES.FINANCE,
    name: 'Margin',
    definition: 'Revenue minus cost. Hidden without finance.margin.read.',
  },
];

@Injectable()
export class AnalyticsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(DomainEventService) private readonly events: DomainEventService,
    @Inject(FinanceService) private readonly finance: FinanceService,
  ) {}

  async snapshot(organizationId: string, modules: string[]): Promise<AnalyticsSnapshot> {
    const [exportCount, savedReportCount] = await Promise.all([
      this.prisma.analyticsExportJob.count({ where: { organizationId } }),
      this.prisma.analyticsSavedReport.count({ where: { organizationId, deletedAt: null } }),
    ]);
    return {
      availableSources: this.availableSources(modules),
      exportCount,
      savedReportCount,
    };
  }

  definitions() {
    return ANALYTICS_DEFINITIONS;
  }

  async dashboard(
    organizationId: string,
    source: string,
    modules: string[],
    features: string[],
    permissions: string[],
  ): Promise<AnalyticsDashboard> {
    const normalized = this.requireSource(source);
    this.assertSourceModule(normalized, modules);
    const metrics = await this.metricsFor(organizationId, normalized, modules, features, permissions);
    return { source: normalized, metrics };
  }

  async listReports(organizationId: string) {
    const rows = await this.prisma.analyticsSavedReport.findMany({
      where: { organizationId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => this.toReport(row));
  }

  async getReport(organizationId: string, id: string) {
    const row = await this.prisma.analyticsSavedReport.findFirst({
      where: { id, organizationId, deletedAt: null },
    });
    if (!row) {
      throw notFound();
    }
    return this.toReport(row);
  }

  async createReport(
    organizationId: string,
    actorUserId: string,
    modules: string[],
    features: string[],
    body: Record<string, unknown>,
  ) {
    if (!features.includes(FEATURE_KEYS.ANALYTICS_SAVED_REPORTS)) {
      throw featureNotEnabled(FEATURE_KEYS.ANALYTICS_SAVED_REPORTS);
    }
    const name = this.requiredString(body.name, 'name');
    const source = this.requireSource(body.source);
    this.assertSourceModule(source, modules);
    const filters = this.asObject(body.filters);
    const row = await this.prisma.analyticsSavedReport.create({
      data: {
        id: newId(),
        organizationId,
        name,
        source,
        filters: filters as Prisma.InputJsonObject,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      },
    });
    await this.events.emit({
      organizationId,
      actorUserId,
      name: 'AnalyticsReportCreated',
      resourceType: 'analytics_saved_report',
      resourceId: row.id,
    });
    return this.toReport(row);
  }

  async listExports(organizationId: string) {
    const rows = await this.prisma.analyticsExportJob.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map((row) => this.toExport(row));
  }

  async getExport(organizationId: string, id: string) {
    const row = await this.requireExport(organizationId, id);
    return this.toExport(row);
  }

  async downloadExport(organizationId: string, id: string): Promise<AnalyticsExportDownload> {
    const row = await this.requireExport(organizationId, id);
    if (row.status !== 'COMPLETED' || !row.csvText) {
      throw validationError('Export is not ready.');
    }
    return { filename: row.filename, csv: row.csvText };
  }

  async createExport(
    organizationId: string,
    actorUserId: string,
    modules: string[],
    features: string[],
    permissions: string[],
    body: Record<string, unknown>,
  ) {
    if (!features.includes(FEATURE_KEYS.ANALYTICS_EXPORT)) {
      throw featureNotEnabled(FEATURE_KEYS.ANALYTICS_EXPORT);
    }
    const source = this.requireSource(body.source);
    this.assertSourceModule(source, modules);
    const filename = `${source}-${new Date().toISOString().slice(0, 10)}.csv`;
    const row = await this.prisma.analyticsExportJob.create({
      data: {
        id: newId(),
        organizationId,
        source,
        status: 'PENDING',
        filename,
        createdBy: actorUserId,
      },
    });
    try {
      const dashboard = await this.dashboard(organizationId, source, modules, features, permissions);
      const csv = this.toCsv(dashboard);
      const completed = await this.prisma.analyticsExportJob.update({
        where: { id: row.id },
        data: { status: 'COMPLETED', csvText: csv, completedAt: new Date() },
      });
      await this.events.emit({
        organizationId,
        actorUserId,
        name: 'AnalyticsExportCompleted',
        resourceType: 'analytics_export_job',
        resourceId: completed.id,
      });
      return this.toExport(completed);
    } catch (error) {
      await this.prisma.analyticsExportJob.update({
        where: { id: row.id },
        data: {
          status: 'FAILED',
          error: error instanceof Error ? error.message : 'Export failed',
          completedAt: new Date(),
        },
      });
      throw error;
    }
  }

  private async metricsFor(
    organizationId: string,
    source: string,
    modules: string[],
    features: string[],
    permissions: string[],
  ): Promise<AnalyticsMetricValue[]> {
    switch (source) {
      case ANALYTICS_SOURCES.RECRUITING:
        return this.recruiting(organizationId);
      case ANALYTICS_SOURCES.CRM:
        return this.crm(organizationId, permissions);
      case ANALYTICS_SOURCES.TALENT:
        return this.talent(organizationId, features);
      case ANALYTICS_SOURCES.STAFFING:
        return this.staffing(organizationId);
      case ANALYTICS_SOURCES.DELIVERY:
        return this.delivery(organizationId);
      case ANALYTICS_SOURCES.FINANCE:
        return this.financeDash(organizationId, modules, features, permissions);
      default:
        throw validationError('Unknown analytics source.');
    }
  }

  private async recruiting(organizationId: string): Promise<AnalyticsMetricValue[]> {
    const [candidates, jobs, submissions, interviews, offers, placements] = await Promise.all([
      this.prisma.candidate.count({ where: { organizationId, deletedAt: null, status: 'ACTIVE' } }),
      this.prisma.job.count({ where: { organizationId, deletedAt: null, status: 'OPEN' } }),
      this.prisma.submission.findMany({
        where: { organizationId, deletedAt: null },
        select: { id: true, createdAt: true, ownerUserId: true },
      }),
      this.prisma.interview.findMany({
        where: { organizationId },
        select: { submissionId: true },
      }),
      this.prisma.offer.findMany({
        where: { organizationId },
        select: { status: true },
      }),
      this.prisma.placement.findMany({
        where: { organizationId },
        select: { createdAt: true, submission: { select: { createdAt: true } } },
      }),
    ]);
    const interviewed = new Set(interviews.map((row) => row.submissionId));
    const hireDays = placements.map(
      (row) => (row.createdAt.getTime() - row.submission.createdAt.getTime()) / 86_400_000,
    );
    const decided = offers.filter((row) => row.status === 'ACCEPTED' || row.status === 'DECLINED');
    const accepted = offers.filter((row) => row.status === 'ACCEPTED').length;
    const owners = new Map<string, number>();
    for (const submission of submissions) {
      const key = submission.ownerUserId ?? 'unassigned';
      owners.set(key, (owners.get(key) ?? 0) + 1);
    }
    const topOwner = [...owners.entries()].sort((left, right) => right[1] - left[1])[0];
    return [
      metric('time_to_hire_days', 'Time to hire', average(hireDays), 'days'),
      metric('candidates_per_job', 'Candidates / job', jobs ? round(candidates / jobs, 2) : null),
      metric(
        'submission_to_interview_rate',
        'Submission → interview',
        submissions.length ? Math.round((interviewed.size / submissions.length) * 100) : null,
        '%',
      ),
      metric(
        'interview_to_offer_rate',
        'Interview → offer',
        interviewed.size ? Math.round((offers.length / interviewed.size) * 100) : null,
        '%',
      ),
      metric(
        'offer_acceptance_rate',
        'Offer acceptance',
        decided.length ? Math.round((accepted / decided.length) * 100) : null,
        '%',
      ),
      metric('recruiter_activity', 'Top recruiter submissions', topOwner ? topOwner[1] : 0),
    ];
  }

  private async crm(organizationId: string, permissions: string[]): Promise<AnalyticsMetricValue[]> {
    const pipeline = await this.prisma.opportunityPipelineStage.findMany({
      where: { organizationId },
    });
    const outcomeByKey = new Map(pipeline.map((stage) => [stage.key, stage.outcome]));
    const rows = await this.prisma.opportunity.findMany({
      where: { organizationId, deletedAt: null },
    });
    const open = rows.filter((row) => (outcomeByKey.get(row.stageKey) ?? 'OPEN') === 'OPEN');
    const won = rows.filter((row) => outcomeByKey.get(row.stageKey) === 'WON');
    const lost = rows.filter((row) => outcomeByKey.get(row.stageKey) === 'LOST');
    const sensitive = permissions.includes(PERMISSIONS.FORECAST_SENSITIVE);
    const closedDecided = won.length + lost.length;
    const cycleDays = won
      .filter((row) => row.closedAt)
      .map((row) => (row.closedAt!.getTime() - row.createdAt.getTime()) / 86_400_000);
    return [
      metric(
        'pipeline_value',
        'Pipeline',
        sensitive ? open.reduce((sum, row) => sum + (row.amount ?? 0), 0) : 'Restricted',
      ),
      metric(
        'weighted_pipeline',
        'Weighted pipeline',
        sensitive ? Math.round(open.reduce((sum, row) => sum + ((row.amount ?? 0) * row.probability) / 100, 0)) : 'Restricted',
      ),
      metric('win_rate', 'Win rate', closedDecided ? Math.round((won.length / closedDecided) * 100) : null, '%'),
      metric('sales_cycle_days', 'Sales cycle', average(cycleDays), 'days'),
      metric('forecast_open_count', 'Open deals', open.length),
    ];
  }

  private async talent(organizationId: string, features: string[]): Promise<AnalyticsMetricValue[]> {
    const [people, skillRows] = await Promise.all([
      this.prisma.talentProfile.findMany({
        where: { organizationId, deletedAt: null, status: 'ACTIVE' },
        select: { seniority: true },
      }),
      this.prisma.talentSkill.findMany({
        where: { talent: { organizationId, deletedAt: null, status: 'ACTIVE' } },
        select: { skillId: true },
      }),
    ]);
    const skillCounts = new Map<string, number>();
    for (const skill of skillRows) {
      skillCounts.set(skill.skillId, (skillCounts.get(skill.skillId) ?? 0) + 1);
    }
    const soon = new Date();
    soon.setUTCDate(soon.getUTCDate() + 90);
    const [certificationCount, expiring] = await Promise.all([
      this.prisma.certification.count({
        where: { deletedAt: null, talent: { organizationId, deletedAt: null } },
      }),
      this.prisma.certification.count({
        where: {
          deletedAt: null,
          expiresAt: { lte: soon, gte: new Date() },
          talent: { organizationId, deletedAt: null },
        },
      }),
    ]);
    const seniorities = new Set(people.map((row) => row.seniority).filter(Boolean));
    const metrics: AnalyticsMetricValue[] = [
      metric('skill_count', 'Distinct skills', skillCounts.size),
      metric('skill_gap_count', 'Single-coverage skills', [...skillCounts.values()].filter((count) => count === 1).length),
      metric('seniority_bands', 'Seniority bands', seniorities.size),
      metric('certification_count', 'Certifications', certificationCount),
      metric('expiring_certs_90d', 'Certs expiring (90d)', expiring),
    ];
    if (features.includes(FEATURE_KEYS.TALENT_PERFORMANCE)) {
      const completed = await this.prisma.performanceReview.count({
        where: { status: 'COMPLETED', talent: { organizationId, deletedAt: null } },
      });
      metrics.push(metric('performance_completed', 'Completed reviews', completed));
    }
    return metrics;
  }

  private async staffing(organizationId: string): Promise<AnalyticsMetricValue[]> {
    const [availabilities, allocations, openRequests, people] = await Promise.all([
      this.prisma.talentAvailability.findMany({ where: { organizationId } }),
      this.prisma.allocation.findMany({
        where: { organizationId, status: 'ACTIVE' },
        select: { percent: true },
      }),
      this.prisma.staffingRequest.findMany({
        where: { organizationId, deletedAt: null, status: 'OPEN' },
        select: { roleCount: true },
      }),
      this.prisma.talentProfile.count({ where: { organizationId, deletedAt: null, status: 'ACTIVE' } }),
    ]);
    const now = Date.now();
    const horizon = now + 30 * 86_400_000;
    const upcoming = availabilities.filter((row) => {
      if (row.status !== 'AVAILABLE') {
        return false;
      }
      if (!row.availableFrom) {
        return true;
      }
      const at = row.availableFrom.getTime();
      return at <= horizon;
    }).length;
    return [
      metric('utilization_percent', 'Utilization', allocations.length ? average(allocations.map((row) => row.percent)) : 0, '%'),
      metric('bench_count', 'Bench', availabilities.filter((row) => row.status === 'BENCH').length),
      metric('upcoming_available', 'Upcoming available', upcoming),
      metric('demand_roles', 'Open demand', openRequests.reduce((sum, row) => sum + row.roleCount, 0)),
      metric('capacity_headcount', 'Capacity', people),
    ];
  }

  private async delivery(organizationId: string): Promise<AnalyticsMetricValue[]> {
    const projects = await this.prisma.deliveryProject.findMany({
      where: { organizationId, deletedAt: null, status: 'ACTIVE' },
      select: {
        id: true,
        _count: { select: { members: true } },
        health: { orderBy: { capturedAt: 'desc' }, take: 1 },
      },
    });
    const allocations = await this.prisma.allocation.findMany({
      where: { organizationId, status: 'ACTIVE', projectId: { not: null } },
      select: { percent: true },
    });
    const allocatedFte = allocations.reduce((sum, row) => sum + row.percent, 0) / 100;
    const members = projects.reduce((sum, project) => sum + project._count.members, 0);
    const red = projects.filter((project) => {
      const snap = project.health[0];
      if (!snap) {
        return false;
      }
      return [snap.schedule, snap.budget, snap.team, snap.client, snap.scope, snap.delivery].includes('RED');
    }).length;
    return [
      metric('active_projects', 'Active projects', projects.length),
      metric('health_red_count', 'Red health', red),
      metric('allocated_fte', 'Allocated FTE', round(allocatedFte, 2)),
      metric('delivery_utilization', 'Allocation utilization', members ? round((allocatedFte / members) * 100, 1) : null, '%'),
    ];
  }

  private async financeDash(
    organizationId: string,
    modules: string[],
    features: string[],
    permissions: string[],
  ): Promise<AnalyticsMetricValue[]> {
    const snapshot = await this.finance.snapshot(organizationId, permissions, features);
    void modules;
    return [
      metric('revenue_cents', 'Revenue', snapshot.revenueCents ?? 'Restricted', 'cents'),
      metric('cost_cents', 'Cost', snapshot.costCents ?? 'Restricted', 'cents'),
      metric('margin_cents', 'Margin', snapshot.marginCents ?? 'Restricted', 'cents'),
    ];
  }

  private availableSources(modules: string[]) {
    return SOURCES.filter((source) => modules.includes(SOURCE_MODULE[source] ?? ''));
  }

  private assertSourceModule(source: string, modules: string[]) {
    const moduleKey = SOURCE_MODULE[source];
    if (!moduleKey || !modules.includes(moduleKey)) {
      throw moduleNotEnabled(moduleKey ?? source);
    }
  }

  private requireSource(value: unknown) {
    const text = this.requiredString(value, 'source');
    if (!SOURCES.includes(text as (typeof SOURCES)[number])) {
      throw validationError('Invalid analytics source.');
    }
    return text;
  }

  private async requireExport(organizationId: string, id: string) {
    const row = await this.prisma.analyticsExportJob.findFirst({
      where: { id, organizationId },
    });
    if (!row) {
      throw notFound();
    }
    return row;
  }

  private toCsv(dashboard: AnalyticsDashboard) {
    const lines = ['metric,label,value,unit'];
    for (const item of dashboard.metrics) {
      lines.push(
        [item.key, csvCell(item.label), item.value ?? '', item.unit ?? ''].join(','),
      );
    }
    return `${lines.join('\n')}\n`;
  }

  private toReport(row: {
    id: string;
    name: string;
    source: string;
    filters: unknown;
    createdAt: Date;
  }): AnalyticsSavedReportRecord {
    return {
      id: row.id,
      name: row.name,
      source: row.source,
      filters: this.asObject(row.filters),
      createdAt: row.createdAt.toISOString(),
    };
  }

  private toExport(row: {
    id: string;
    source: string;
    status: string;
    filename: string;
    createdAt: Date;
    completedAt: Date | null;
    error: string | null;
  }): AnalyticsExportRecord {
    return {
      id: row.id,
      source: row.source,
      status: row.status,
      filename: row.filename,
      createdAt: row.createdAt.toISOString(),
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      error: row.error,
    };
  }

  private asObject(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return {};
    }
    return value as Record<string, unknown>;
  }

  private requiredString(value: unknown, field: string) {
    if (typeof value !== 'string' || !value.trim()) {
      throw validationError(`${field} is required.`);
    }
    return value.trim();
  }
}

function metric(key: string, label: string, value: number | string | null, unit?: string): AnalyticsMetricValue {
  return { key, label, value, unit };
}

function average(values: number[]) {
  if (!values.length) {
    return null;
  }
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function round(value: number, digits: number) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function csvCell(value: string) {
  if (value.includes(',') || value.includes('"')) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}
