import { Inject, Injectable } from '@nestjs/common';
import {
  FEATURE_KEYS,
  MODULE_KEYS,
  type TimesheetEntryRecord,
  type TimesheetListItem,
  type TimesheetRecord,
  type TimesheetSnapshot,
} from '@qrew/types';
import { conflict, featureNotEnabled, forbidden, notFound, validationError } from '../../common/app.exception.js';
import { newId } from '../../common/ids.js';
import { paginationMeta, parsePage } from '../../common/pagination.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { DomainEventService } from '../events/domain-event.service.js';

const STATUSES = ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED'] as const;
const MAX_MINUTES_PER_DAY = 12 * 60;

@Injectable()
export class TimesheetService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(DomainEventService) private readonly events: DomainEventService,
  ) {}

  async snapshot(organizationId: string): Promise<TimesheetSnapshot> {
    const [draftCount, submittedCount, approvedCount, rejectedCount] = await this.prisma.$transaction([
      this.prisma.timesheet.count({ where: { organizationId, status: 'DRAFT' } }),
      this.prisma.timesheet.count({ where: { organizationId, status: 'SUBMITTED' } }),
      this.prisma.timesheet.count({ where: { organizationId, status: 'APPROVED' } }),
      this.prisma.timesheet.count({ where: { organizationId, status: 'REJECTED' } }),
    ]);
    return { draftCount, submittedCount, approvedCount, rejectedCount };
  }

  async list(organizationId: string, query: { status?: string; page?: string; pageSize?: string }) {
    const { page, pageSize, skip } = parsePage(query.page, query.pageSize);
    const where = {
      organizationId,
      ...(query.status ? { status: this.requireEnum(query.status, STATUSES, 'status') } : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.timesheet.count({ where }),
      this.prisma.timesheet.findMany({
        where,
        include: { talent: true, entries: true },
        orderBy: { periodStart: 'desc' },
        skip,
        take: pageSize,
      }),
    ]);
    return {
      data: rows.map((row) => this.toList(row)),
      meta: { pagination: paginationMeta(page, pageSize, total) },
    };
  }

  async create(organizationId: string, actorUserId: string, body: Record<string, unknown>, modules: string[]) {
    if (!modules.includes(MODULE_KEYS.TALENT)) {
      throw validationError('Timesheets require the Talent module.');
    }
    const talentProfileId = this.requiredString(body.talentProfileId, 'talentProfileId');
    const talent = await this.prisma.talentProfile.findFirst({
      where: { id: talentProfileId, organizationId, deletedAt: null },
    });
    if (!talent) {
      throw notFound('Talent profile not found.');
    }
    const periodStart = this.startOfWeek(this.requireDate(body.periodStart, 'periodStart'));
    const periodEnd = new Date(periodStart);
    periodEnd.setUTCDate(periodEnd.getUTCDate() + 6);
    try {
      const row = await this.prisma.timesheet.create({
        data: {
          id: newId(),
          organizationId,
          talentProfileId,
          periodStart,
          periodEnd,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        },
        include: this.include(),
      });
      return this.toRecord(row);
    } catch {
      throw conflict('A timesheet already exists for this person and week.');
    }
  }

  async get(organizationId: string, id: string) {
    const row = await this.prisma.timesheet.findFirst({
      where: { id, organizationId },
      include: this.include(),
    });
    if (!row) {
      throw notFound('Timesheet not found.');
    }
    return this.toRecord(row);
  }

  async addEntry(organizationId: string, actorUserId: string, id: string, body: Record<string, unknown>, modules: string[]) {
    const sheet = await this.requireEditable(organizationId, id);
    const minutes = this.requireMinutes(body.minutes);
    const workDate = this.requireDate(body.workDate, 'workDate');
    if (workDate < sheet.periodStart || workDate > sheet.periodEnd) {
      throw validationError('workDate must fall in the timesheet period.');
    }
    const description = this.optionalString(body.description);
    if (!description) {
      throw validationError('description is required.');
    }
    const projectId = await this.resolveProject(organizationId, body.projectId, modules);
    const existing = await this.prisma.timesheetEntry.aggregate({
      where: { timesheetId: id, workDate },
      _sum: { minutes: true },
    });
    if ((existing._sum.minutes ?? 0) + minutes > MAX_MINUTES_PER_DAY) {
      throw validationError('Maximum 12 hours per day.');
    }
    await this.prisma.timesheetEntry.create({
      data: {
        id: newId(),
        timesheetId: id,
        workDate,
        projectId,
        minutes,
        description,
        billable: body.billable === undefined ? true : Boolean(body.billable),
      },
    });
    await this.prisma.timesheet.update({ where: { id }, data: { updatedBy: actorUserId } });
    return this.get(organizationId, id);
  }

  async removeEntry(organizationId: string, id: string, entryId: string) {
    await this.requireEditable(organizationId, id);
    const entry = await this.prisma.timesheetEntry.findFirst({ where: { id: entryId, timesheetId: id } });
    if (!entry) {
      throw notFound('Entry not found.');
    }
    await this.prisma.timesheetEntry.delete({ where: { id: entryId } });
    return this.get(organizationId, id);
  }

  async submit(organizationId: string, actorUserId: string, id: string) {
    const sheet = await this.requireEditable(organizationId, id);
    if (sheet.entries.length === 0) {
      throw validationError('Add at least one entry before submitting.');
    }
    await this.transition(organizationId, actorUserId, id, 'SUBMITTED', 'SUBMITTED', null);
    await this.events.emit({
      organizationId,
      actorUserId,
      name: 'TimesheetSubmitted',
      resourceType: 'timesheet',
      resourceId: id,
    });
    return this.get(organizationId, id);
  }

  async decide(
    organizationId: string,
    actorUserId: string,
    id: string,
    action: 'APPROVED' | 'REJECTED',
    note: unknown,
    features: string[],
  ) {
    if (!features.includes(FEATURE_KEYS.TIMESHEETS_APPROVAL)) {
      throw featureNotEnabled(FEATURE_KEYS.TIMESHEETS_APPROVAL);
    }
    const sheet = await this.prisma.timesheet.findFirst({ where: { id, organizationId } });
    if (!sheet) {
      throw notFound('Timesheet not found.');
    }
    if (sheet.status !== 'SUBMITTED') {
      throw forbidden('Only submitted timesheets can be decided.');
    }
    await this.transition(organizationId, actorUserId, id, action, action, this.optionalString(note) ?? null);
    await this.events.emit({
      organizationId,
      actorUserId,
      name: action === 'APPROVED' ? 'TimesheetApproved' : 'TimesheetRejected',
      resourceType: 'timesheet',
      resourceId: id,
    });
    return this.get(organizationId, id);
  }

  private async transition(
    organizationId: string,
    actorUserId: string,
    id: string,
    status: 'SUBMITTED' | 'APPROVED' | 'REJECTED',
    action: 'SUBMITTED' | 'APPROVED' | 'REJECTED',
    note: string | null,
  ) {
    await this.prisma.$transaction([
      this.prisma.timesheet.update({
        where: { id },
        data: { status, updatedBy: actorUserId },
      }),
      this.prisma.timesheetDecision.create({
        data: { id: newId(), timesheetId: id, action, note, actorUserId },
      }),
    ]);
    void organizationId;
  }

  private async requireEditable(organizationId: string, id: string) {
    const row = await this.prisma.timesheet.findFirst({
      where: { id, organizationId },
      include: this.include(),
    });
    if (!row) {
      throw notFound('Timesheet not found.');
    }
    if (row.status !== 'DRAFT' && row.status !== 'REJECTED') {
      throw forbidden('Only draft or rejected timesheets can be edited.');
    }
    if (row.status === 'REJECTED') {
      await this.prisma.timesheet.update({ where: { id }, data: { status: 'DRAFT' } });
    }
    return row;
  }

  private async resolveProject(organizationId: string, value: unknown, modules: string[]) {
    const projectId = this.optionalString(value);
    if (!projectId) {
      return null;
    }
    if (!modules.includes(MODULE_KEYS.DELIVERY)) {
      throw validationError('Project entries require the Delivery module.');
    }
    const project = await this.prisma.deliveryProject.findFirst({
      where: { id: projectId, organizationId, deletedAt: null },
    });
    if (!project) {
      throw notFound('Delivery project not found.');
    }
    return project.id;
  }

  private include() {
    return {
      talent: true,
      entries: { include: { project: true }, orderBy: { workDate: 'asc' as const } },
      history: { orderBy: { createdAt: 'asc' as const } },
    };
  }

  private toList(row: {
    id: string;
    talentProfileId: string;
    periodStart: Date;
    periodEnd: Date;
    status: string;
    updatedAt: Date;
    talent: { firstName: string; lastName: string };
    entries: Array<{ minutes: number }>;
  }): TimesheetListItem {
    return {
      id: row.id,
      talentProfileId: row.talentProfileId,
      talentName: `${row.talent.firstName} ${row.talent.lastName}`,
      periodStart: this.isoDate(row.periodStart) ?? '',
      periodEnd: this.isoDate(row.periodEnd) ?? '',
      status: row.status,
      totalMinutes: row.entries.reduce((sum, item) => sum + item.minutes, 0),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toRecord(row: {
    id: string;
    talentProfileId: string;
    periodStart: Date;
    periodEnd: Date;
    status: string;
    updatedAt: Date;
    talent: { firstName: string; lastName: string };
    entries: Array<{
      id: string;
      workDate: Date;
      projectId: string | null;
      minutes: number;
      description: string | null;
      billable: boolean;
      project: { name: string } | null;
    }>;
    history: Array<{ id: string; action: string; note: string | null; actorUserId: string | null; createdAt: Date }>;
  }): TimesheetRecord {
    return {
      ...this.toList(row),
      entries: row.entries.map((item): TimesheetEntryRecord => ({
        id: item.id,
        workDate: this.isoDate(item.workDate) ?? '',
        projectId: item.projectId,
        projectName: item.project?.name ?? null,
        minutes: item.minutes,
        description: item.description,
        billable: item.billable,
      })),
      history: row.history.map((item) => ({
        id: item.id,
        action: item.action,
        note: item.note,
        actorUserId: item.actorUserId,
        createdAt: item.createdAt.toISOString(),
      })),
    };
  }

  private requireMinutes(value: unknown) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > MAX_MINUTES_PER_DAY) {
      throw validationError('minutes must be between 1 and 720.');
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
    const text = this.optionalString(value);
    if (!text) {
      throw validationError(`${field} is required.`);
    }
    const parsed = new Date(text);
    if (Number.isNaN(parsed.getTime())) {
      throw validationError('Invalid date.');
    }
    return parsed;
  }

  private startOfWeek(date: Date) {
    const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    const day = next.getUTCDay() || 7;
    next.setUTCDate(next.getUTCDate() - day + 1);
    return next;
  }

  private isoDate(value: Date | null) {
    return value ? value.toISOString().slice(0, 10) : null;
  }
}
