import { Inject, Injectable } from '@nestjs/common';
import { FEATURE_KEYS, MODULE_KEYS, PERMISSIONS, type FinanceForecastBucket, type FinanceRateRecord, type FinanceSnapshot } from '@qrew/types';
import { featureNotEnabled, notFound, validationError } from '../../common/app.exception.js';
import { newId } from '../../common/ids.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';

const KINDS = ['COST', 'BILLING'] as const;
const SCOPES = ['TALENT', 'PROJECT'] as const;

@Injectable()
export class FinanceService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async snapshot(organizationId: string, permissions: string[], features: string[]): Promise<FinanceSnapshot> {
    const rateCount = await this.prisma.financeRate.count({ where: { organizationId } });
    const totals = await this.actuals(organizationId, features);
    return {
      rateCount,
      ...this.mask(totals, permissions),
    };
  }

  async listRates(organizationId: string) {
    const rows = await this.prisma.financeRate.findMany({
      where: { organizationId },
      orderBy: { effectiveFrom: 'desc' },
    });
    return rows.map((row) => this.toRate(row));
  }

  async createRate(organizationId: string, actorUserId: string, body: Record<string, unknown>) {
    const amountCents = this.requireCents(body.amountCents);
    const row = await this.prisma.financeRate.create({
      data: {
        id: newId(),
        organizationId,
        scopeType: this.requireEnum(body.scopeType, SCOPES, 'scopeType'),
        scopeId: this.requiredString(body.scopeId, 'scopeId'),
        kind: this.requireEnum(body.kind, KINDS, 'kind'),
        amountCents,
        currency: this.optionalString(body.currency) ?? 'USD',
        effectiveFrom: this.requireDate(body.effectiveFrom, 'effectiveFrom'),
        effectiveTo: this.parseDate(body.effectiveTo),
        createdBy: actorUserId,
        updatedBy: actorUserId,
      },
    });
    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'FinanceRateCreated',
      resourceType: 'finance_rate',
      resourceId: row.id,
    });
    return this.toRate(row);
  }

  async forecast(
    organizationId: string,
    permissions: string[],
    modules: string[],
    features: string[],
  ): Promise<FinanceForecastBucket[]> {
    if (!features.includes(FEATURE_KEYS.FINANCE_FORECAST)) {
      throw featureNotEnabled(FEATURE_KEYS.FINANCE_FORECAST);
    }
    const buckets = new Map<string, { revenueCents: number; costCents: number }>();
    if (modules.includes(MODULE_KEYS.STAFFING)) {
      const allocations = await this.prisma.allocation.findMany({
        where: { organizationId, status: 'ACTIVE' },
      });
      for (const allocation of allocations) {
        const period = allocation.startDate.toISOString().slice(0, 7);
        const current = buckets.get(period) ?? { revenueCents: 0, costCents: 0 };
        const hours = Math.round((8 * 20 * allocation.percent) / 100);
        const billing = allocation.billingRate ?? (await this.lookupRate(organizationId, 'BILLING', allocation.talentProfileId, allocation.projectId));
        const cost = allocation.costRate ?? (await this.lookupRate(organizationId, 'COST', allocation.talentProfileId, allocation.projectId));
        current.revenueCents += (billing ?? 0) * hours;
        current.costCents += (cost ?? 0) * hours;
        buckets.set(period, current);
      }
    }
    return [...buckets.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([period, totals]) => ({
        period,
        ...this.mask(totals, permissions),
      }));
  }

  async actualsView(organizationId: string, permissions: string[], features: string[]) {
    if (!features.includes(FEATURE_KEYS.FINANCE_ACTUALS)) {
      throw featureNotEnabled(FEATURE_KEYS.FINANCE_ACTUALS);
    }
    return this.mask(await this.actuals(organizationId, features), permissions);
  }

  private async actuals(organizationId: string, features: string[]) {
    if (!features.includes(FEATURE_KEYS.FINANCE_ACTUALS)) {
      return { revenueCents: 0, costCents: 0 };
    }
    const entries = await this.prisma.timesheetEntry.findMany({
      where: { timesheet: { organizationId, status: 'APPROVED' }, billable: true },
      include: { timesheet: true },
    });
    let revenueCents = 0;
    let costCents = 0;
    for (const entry of entries) {
      const billing = await this.lookupRate(organizationId, 'BILLING', entry.timesheet.talentProfileId, entry.projectId);
      const cost = await this.lookupRate(organizationId, 'COST', entry.timesheet.talentProfileId, entry.projectId);
      revenueCents += this.amountForMinutes(billing, entry.minutes);
      costCents += this.amountForMinutes(cost, entry.minutes);
    }
    return { revenueCents, costCents };
  }

  private async lookupRate(
    organizationId: string,
    kind: 'COST' | 'BILLING',
    talentProfileId: string,
    projectId: string | null,
  ) {
    const rows = await this.prisma.financeRate.findMany({
      where: {
        organizationId,
        kind,
        OR: [
          { scopeType: 'TALENT', scopeId: talentProfileId },
          ...(projectId ? [{ scopeType: 'PROJECT' as const, scopeId: projectId }] : []),
        ],
      },
      orderBy: { effectiveFrom: 'desc' },
    });
    return rows[0]?.amountCents ?? null;
  }

  private amountForMinutes(rateCents: number | null, minutes: number) {
    if (rateCents == null) {
      return 0;
    }
    return Math.round((rateCents * minutes) / 60);
  }

  private mask(totals: { revenueCents: number; costCents: number }, permissions: string[]) {
    const canMargin = permissions.includes(PERMISSIONS.FINANCE_MARGIN_READ);
    return {
      revenueCents: canMargin ? totals.revenueCents : null,
      costCents: canMargin ? totals.costCents : null,
      marginCents: canMargin ? totals.revenueCents - totals.costCents : null,
    };
  }

  private toRate(row: {
    id: string;
    scopeType: string;
    scopeId: string;
    kind: string;
    amountCents: number;
    currency: string;
    effectiveFrom: Date;
    effectiveTo: Date | null;
  }): FinanceRateRecord {
    return {
      id: row.id,
      scopeType: row.scopeType,
      scopeId: row.scopeId,
      kind: row.kind,
      amountCents: row.amountCents,
      currency: row.currency,
      effectiveFrom: row.effectiveFrom.toISOString().slice(0, 10),
      effectiveTo: row.effectiveTo ? row.effectiveTo.toISOString().slice(0, 10) : null,
    };
  }

  private requireCents(value: unknown) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0 || !Number.isInteger(Number(parsed))) {
      throw validationError('amountCents must be a non-negative integer.');
    }
    return Math.round(parsed);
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
}
