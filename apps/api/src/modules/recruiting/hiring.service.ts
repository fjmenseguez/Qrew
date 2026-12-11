import { Inject, Injectable } from '@nestjs/common';
import {
  PERMISSIONS,
  type InterviewFeedbackRecord,
  type InterviewRecord,
  type InterviewTemplateRecord,
  type OfferRecord,
  type PlacementRecord,
  type ScorecardCriterion,
} from '@qrew/types';
import { conflict, forbidden, notFound, validationError } from '../../common/app.exception.js';
import { newId } from '../../common/ids.js';
import type { Prisma } from '../../infrastructure/prisma-client.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { DomainEventService } from '../events/domain-event.service.js';
import { RecruitingService } from './recruiting.service.js';

const INTERVIEW_TYPES = ['PHONE', 'VIDEO', 'ONSITE', 'OTHER'] as const;
const INTERVIEW_STATUSES = ['SCHEDULED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'] as const;
const OFFER_STATUSES = ['DRAFT', 'APPROVAL', 'SENT', 'ACCEPTED', 'DECLINED', 'EXPIRED'] as const;
const RECOMMENDATIONS = ['STRONG_YES', 'YES', 'NEUTRAL', 'NO', 'STRONG_NO'] as const;
const EMPLOYMENT_TYPES = ['FULL_TIME', 'CONTRACT'] as const;

type InterviewType = (typeof INTERVIEW_TYPES)[number];
type InterviewStatus = (typeof INTERVIEW_STATUSES)[number];
type OfferStatus = (typeof OFFER_STATUSES)[number];
type FeedbackRecommendation = (typeof RECOMMENDATIONS)[number];
type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

const OFFER_TRANSITIONS: Record<OfferStatus, OfferStatus[]> = {
  DRAFT: ['APPROVAL'],
  APPROVAL: ['SENT', 'DRAFT'],
  SENT: ['ACCEPTED', 'DECLINED', 'EXPIRED'],
  ACCEPTED: [],
  DECLINED: [],
  EXPIRED: [],
};

const DEFAULT_CRITERIA: ScorecardCriterion[] = [
  { key: 'communication', label: 'Communication', maxScore: 5 },
  { key: 'technical', label: 'Technical', maxScore: 5 },
  { key: 'culture', label: 'Culture fit', maxScore: 5 },
];

const interviewInclude = {
  submission: { include: { candidate: true, job: true } },
  feedback: { orderBy: { createdAt: 'asc' as const } },
};

const offerInclude = {
  submission: { include: { candidate: true, job: true } },
};

const placementInclude = {
  submission: { include: { candidate: true, job: true } },
};

@Injectable()
export class HiringService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RecruitingService) private readonly recruiting: RecruitingService,
    @Inject(DomainEventService) private readonly events: DomainEventService,
  ) {}

  async ensureDefaultTemplate(organizationId: string) {
    const existing = await this.prisma.interviewTemplate.count({ where: { organizationId } });
    if (existing > 0) {
      return;
    }
    await this.prisma.interviewTemplate.create({
      data: {
        id: newId(),
        organizationId,
        name: 'Standard interview',
        interviewType: 'VIDEO',
        durationMinutes: 45,
        criteria: DEFAULT_CRITERIA as unknown as Prisma.InputJsonValue,
      },
    });
  }

  async listTemplates(organizationId: string): Promise<InterviewTemplateRecord[]> {
    await this.ensureDefaultTemplate(organizationId);
    const rows = await this.prisma.interviewTemplate.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((row) => this.toTemplate(row));
  }

  async createTemplate(organizationId: string, body: Record<string, unknown>) {
    const name = this.requiredString(body.name, 'name');
    const row = await this.prisma.interviewTemplate.create({
      data: {
        id: newId(),
        organizationId,
        name,
        interviewType: this.optionalEnum(body.interviewType, INTERVIEW_TYPES, 'interviewType') ?? 'VIDEO',
        durationMinutes: this.optionalInt(body.durationMinutes) ?? 45,
        criteria: this.parseCriteria(body.criteria) as unknown as Prisma.InputJsonValue,
      },
    });
    return this.toTemplate(row);
  }

  async listInterviews(organizationId: string): Promise<InterviewRecord[]> {
    const rows = await this.prisma.interview.findMany({
      where: { organizationId },
      include: interviewInclude,
      orderBy: { scheduledAt: 'asc' },
    });
    return rows.map((row) => this.toInterview(row));
  }

  async getInterview(organizationId: string, id: string): Promise<InterviewRecord> {
    const row = await this.prisma.interview.findFirst({
      where: { id, organizationId },
      include: interviewInclude,
    });
    if (!row) {
      throw notFound('Interview not found.');
    }
    return this.toInterview(row);
  }

  async createInterview(organizationId: string, actorUserId: string, body: Record<string, unknown>) {
    const submissionId = this.requiredString(body.submissionId, 'submissionId');
    const submission = await this.requireSubmission(organizationId, submissionId);
    const scheduledAt = this.requireDate(body.scheduledAt, 'scheduledAt');
    const templateId = this.optionalString(body.templateId) ?? null;
    let interviewType =
      this.optionalEnum(body.interviewType, INTERVIEW_TYPES, 'interviewType') ?? ('VIDEO' as InterviewType);
    let durationMinutes = this.optionalInt(body.durationMinutes) ?? 45;
    if (templateId) {
      const template = await this.prisma.interviewTemplate.findFirst({
        where: { id: templateId, organizationId },
      });
      if (!template) {
        throw notFound('Interview template not found.');
      }
      interviewType = template.interviewType;
      durationMinutes = template.durationMinutes;
    }
    const interviewers = this.parseIdList(body.interviewerUserIds);
    const row = await this.prisma.interview.create({
      data: {
        id: newId(),
        organizationId,
        submissionId: submission.id,
        templateId,
        interviewType,
        scheduledAt,
        durationMinutes,
        meetingUrl: this.optionalString(body.meetingUrl) ?? null,
        interviewerUserIds: interviewers.length ? interviewers : [actorUserId],
        createdBy: actorUserId,
        updatedBy: actorUserId,
      },
      include: interviewInclude,
    });
    return this.toInterview(row);
  }

  async updateInterview(
    organizationId: string,
    actorUserId: string,
    id: string,
    body: Record<string, unknown>,
  ) {
    const existing = await this.prisma.interview.findFirst({ where: { id, organizationId } });
    if (!existing) {
      throw notFound('Interview not found.');
    }
    const nextStatus = this.optionalEnum(body.status, INTERVIEW_STATUSES, 'status');
    if (nextStatus && nextStatus !== existing.status) {
      if (existing.status !== 'SCHEDULED') {
        throw validationError('Only scheduled interviews can change status here. Use complete for outcomes.');
      }
      if (nextStatus !== 'CANCELLED' && nextStatus !== 'NO_SHOW') {
        throw validationError('Use complete to mark an interview completed.');
      }
    }
    const row = await this.prisma.interview.update({
      where: { id },
      data: {
        scheduledAt: this.parseDate(body.scheduledAt) ?? existing.scheduledAt,
        durationMinutes: this.optionalInt(body.durationMinutes) ?? existing.durationMinutes,
        meetingUrl:
          body.meetingUrl === undefined ? existing.meetingUrl : (this.optionalString(body.meetingUrl) ?? null),
        interviewType:
          this.optionalEnum(body.interviewType, INTERVIEW_TYPES, 'interviewType') ?? existing.interviewType,
        interviewerUserIds: body.interviewerUserIds
          ? this.parseIdList(body.interviewerUserIds)
          : existing.interviewerUserIds,
        status: nextStatus ?? existing.status,
        updatedBy: actorUserId,
      },
      include: interviewInclude,
    });
    return this.toInterview(row);
  }

  async completeInterview(organizationId: string, actorUserId: string, id: string) {
    const existing = await this.prisma.interview.findFirst({ where: { id, organizationId } });
    if (!existing) {
      throw notFound('Interview not found.');
    }
    if (existing.status !== 'SCHEDULED') {
      throw validationError('Only scheduled interviews can be completed.');
    }
    const row = await this.prisma.interview.update({
      where: { id },
      data: { status: 'COMPLETED', updatedBy: actorUserId },
      include: interviewInclude,
    });
    await this.events.emit({
      organizationId,
      actorUserId,
      name: 'InterviewCompleted',
      resourceType: 'interview',
      resourceId: id,
    });
    return this.toInterview(row);
  }

  async addFeedback(
    organizationId: string,
    actorUserId: string,
    interviewId: string,
    body: Record<string, unknown>,
  ) {
    const interview = await this.prisma.interview.findFirst({
      where: { id: interviewId, organizationId },
    });
    if (!interview) {
      throw notFound('Interview not found.');
    }
    if (interview.status === 'CANCELLED') {
      throw validationError('Cannot add feedback to a cancelled interview.');
    }
    try {
      await this.prisma.interviewFeedback.create({
        data: {
          id: newId(),
          interviewId,
          reviewerUserId: actorUserId,
          scores: this.parseScores(body.scores) as Prisma.InputJsonValue,
          strengths: this.optionalString(body.strengths) ?? null,
          weaknesses: this.optionalString(body.weaknesses) ?? null,
          notes: this.optionalString(body.notes) ?? null,
          recommendation:
            this.optionalEnum(body.recommendation, RECOMMENDATIONS, 'recommendation') ?? 'NEUTRAL',
        },
      });
    } catch {
      throw conflict('Feedback already submitted for this interview.');
    }
    return this.getInterview(organizationId, interviewId);
  }

  async listOffers(organizationId: string, permissions: string[]): Promise<OfferRecord[]> {
    const rows = await this.prisma.offer.findMany({
      where: { organizationId },
      include: offerInclude,
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((row) => this.toOffer(row, permissions));
  }

  async getOffer(organizationId: string, id: string, permissions: string[]): Promise<OfferRecord> {
    const row = await this.prisma.offer.findFirst({
      where: { id, organizationId },
      include: offerInclude,
    });
    if (!row) {
      throw notFound('Offer not found.');
    }
    return this.toOffer(row, permissions);
  }

  async createOffer(organizationId: string, actorUserId: string, permissions: string[], body: Record<string, unknown>) {
    const submissionId = this.requiredString(body.submissionId, 'submissionId');
    await this.requireSubmission(organizationId, submissionId);
    this.assertCompensationAccess(body, permissions);
    const row = await this.prisma.offer.create({
      data: {
        id: newId(),
        organizationId,
        submissionId,
        status: 'DRAFT',
        compensationAmount: this.optionalInt(body.compensationAmount) ?? null,
        compensationCurrency: this.optionalString(body.compensationCurrency) ?? null,
        startDate: this.parseDate(body.startDate) ?? null,
        employmentType: this.optionalEnum(body.employmentType, EMPLOYMENT_TYPES, 'employmentType') ?? null,
        notes: this.optionalString(body.notes) ?? null,
        expiresAt: this.parseDate(body.expiresAt) ?? null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      },
      include: offerInclude,
    });
    return this.toOffer(row, permissions);
  }

  async updateOffer(
    organizationId: string,
    actorUserId: string,
    id: string,
    permissions: string[],
    body: Record<string, unknown>,
  ) {
    const existing = await this.prisma.offer.findFirst({ where: { id, organizationId } });
    if (!existing) {
      throw notFound('Offer not found.');
    }
    if (existing.status !== 'DRAFT' && existing.status !== 'APPROVAL') {
      throw validationError('Only draft or approval offers can be edited.');
    }
    this.assertCompensationAccess(body, permissions);
    const row = await this.prisma.offer.update({
      where: { id },
      data: {
        compensationAmount:
          body.compensationAmount === undefined
            ? existing.compensationAmount
            : (this.optionalInt(body.compensationAmount) ?? null),
        compensationCurrency:
          body.compensationCurrency === undefined
            ? existing.compensationCurrency
            : (this.optionalString(body.compensationCurrency) ?? null),
        startDate: body.startDate === undefined ? existing.startDate : (this.parseDate(body.startDate) ?? null),
        employmentType:
          body.employmentType === undefined
            ? existing.employmentType
            : (this.optionalEnum(body.employmentType, EMPLOYMENT_TYPES, 'employmentType') ?? null),
        notes: body.notes === undefined ? existing.notes : (this.optionalString(body.notes) ?? null),
        expiresAt: body.expiresAt === undefined ? existing.expiresAt : (this.parseDate(body.expiresAt) ?? null),
        updatedBy: actorUserId,
      },
      include: offerInclude,
    });
    return this.toOffer(row, permissions);
  }

  async transitionOffer(
    organizationId: string,
    actorUserId: string,
    id: string,
    permissions: string[],
    status: string | undefined,
  ) {
    const next = this.optionalEnum(status, OFFER_STATUSES, 'status');
    if (!next) {
      throw validationError('status is required.');
    }
    const existing = await this.prisma.offer.findFirst({
      where: { id, organizationId },
      include: offerInclude,
    });
    if (!existing) {
      throw notFound('Offer not found.');
    }
    const allowed = OFFER_TRANSITIONS[existing.status];
    if (!allowed.includes(next)) {
      throw validationError(`Cannot move offer from ${existing.status} to ${next}.`);
    }
    if (next === 'ACCEPTED') {
      return this.acceptOffer(organizationId, actorUserId, existing, permissions);
    }
    const row = await this.prisma.offer.update({
      where: { id },
      data: { status: next, updatedBy: actorUserId },
      include: offerInclude,
    });
    return this.toOffer(row, permissions);
  }

  async listPlacements(organizationId: string): Promise<PlacementRecord[]> {
    const rows = await this.prisma.placement.findMany({
      where: { organizationId },
      include: placementInclude,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => this.toPlacement(row));
  }

  async getPlacement(organizationId: string, id: string): Promise<PlacementRecord> {
    const row = await this.prisma.placement.findFirst({
      where: { id, organizationId },
      include: placementInclude,
    });
    if (!row) {
      throw notFound('Placement not found.');
    }
    return this.toPlacement(row);
  }

  private async acceptOffer(
    organizationId: string,
    actorUserId: string,
    existing: {
      id: string;
      submissionId: string;
      startDate: Date | null;
      submission: { candidateId: string; jobId: string; candidate: { firstName: string; lastName: string }; job: { title: string } };
    },
    permissions: string[],
  ) {
    const duplicate = await this.prisma.placement.findUnique({
      where: { submissionId: existing.submissionId },
    });
    if (duplicate) {
      throw conflict('This submission already has a placement.');
    }
    const placementId = newId();
    await this.prisma.$transaction(async (tx) => {
      await tx.offer.update({
        where: { id: existing.id },
        data: { status: 'ACCEPTED', updatedBy: actorUserId },
      });
      await tx.placement.create({
        data: {
          id: placementId,
          organizationId,
          submissionId: existing.submissionId,
          offerId: existing.id,
          candidateId: existing.submission.candidateId,
          jobId: existing.submission.jobId,
          startDate: existing.startDate,
          createdBy: actorUserId,
        },
      });
    });
    await this.recruiting.moveSubmission(organizationId, actorUserId, existing.submissionId, 'HIRED');
    await this.events.emit({
      organizationId,
      actorUserId,
      name: 'OfferAccepted',
      resourceType: 'offer',
      resourceId: existing.id,
    });
    await this.events.emit({
      organizationId,
      actorUserId,
      name: 'CandidateHired',
      resourceType: 'placement',
      resourceId: placementId,
    });
    return this.getOffer(organizationId, existing.id, permissions);
  }

  private async requireSubmission(organizationId: string, id: string) {
    const submission = await this.prisma.submission.findFirst({
      where: { id, organizationId, deletedAt: null },
    });
    if (!submission) {
      throw notFound('Submission not found.');
    }
    return submission;
  }

  private assertCompensationAccess(body: Record<string, unknown>, permissions: string[]) {
    const touchesPay =
      body.compensationAmount !== undefined || body.compensationCurrency !== undefined;
    if (touchesPay && !permissions.includes(PERMISSIONS.OFFERS_SENSITIVE)) {
      throw forbidden('Compensation is restricted.');
    }
  }

  private toTemplate(row: {
    id: string;
    name: string;
    interviewType: InterviewType;
    durationMinutes: number;
    criteria: unknown;
  }): InterviewTemplateRecord {
    return {
      id: row.id,
      name: row.name,
      interviewType: row.interviewType,
      durationMinutes: row.durationMinutes,
      criteria: this.parseCriteria(row.criteria),
    };
  }

  private toInterview(row: {
    id: string;
    submissionId: string;
    templateId: string | null;
    interviewType: InterviewType;
    scheduledAt: Date;
    durationMinutes: number;
    meetingUrl: string | null;
    status: InterviewStatus;
    interviewerUserIds: string[];
    feedback: Array<{
      id: string;
      reviewerUserId: string;
      scores: unknown;
      strengths: string | null;
      weaknesses: string | null;
      notes: string | null;
      recommendation: FeedbackRecommendation;
      createdAt: Date;
    }>;
    submission: {
      candidate: { firstName: string; lastName: string };
      job: { title: string };
    };
  }): InterviewRecord {
    return {
      id: row.id,
      submissionId: row.submissionId,
      candidateName: `${row.submission.candidate.firstName} ${row.submission.candidate.lastName}`,
      jobTitle: row.submission.job.title,
      templateId: row.templateId,
      interviewType: row.interviewType,
      scheduledAt: row.scheduledAt.toISOString(),
      durationMinutes: row.durationMinutes,
      meetingUrl: row.meetingUrl,
      status: row.status,
      interviewerUserIds: row.interviewerUserIds,
      feedback: row.feedback.map((item) => this.toFeedback(item)),
    };
  }

  private toFeedback(row: {
    id: string;
    reviewerUserId: string;
    scores: unknown;
    strengths: string | null;
    weaknesses: string | null;
    notes: string | null;
    recommendation: FeedbackRecommendation;
    createdAt: Date;
  }): InterviewFeedbackRecord {
    return {
      id: row.id,
      reviewerUserId: row.reviewerUserId,
      scores: this.parseScores(row.scores),
      strengths: row.strengths,
      weaknesses: row.weaknesses,
      notes: row.notes,
      recommendation: row.recommendation,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private toOffer(
    row: {
      id: string;
      submissionId: string;
      status: OfferStatus;
      compensationAmount: number | null;
      compensationCurrency: string | null;
      startDate: Date | null;
      employmentType: EmploymentType | null;
      notes: string | null;
      expiresAt: Date | null;
      updatedAt: Date;
      submission: {
        candidate: { firstName: string; lastName: string };
        job: { title: string };
      };
    },
    permissions: string[],
  ): OfferRecord {
    const sensitive = permissions.includes(PERMISSIONS.OFFERS_SENSITIVE);
    return {
      id: row.id,
      submissionId: row.submissionId,
      candidateName: `${row.submission.candidate.firstName} ${row.submission.candidate.lastName}`,
      jobTitle: row.submission.job.title,
      status: row.status,
      compensationAmount: sensitive ? row.compensationAmount : null,
      compensationCurrency: sensitive ? row.compensationCurrency : null,
      startDate: this.isoDate(row.startDate),
      employmentType: row.employmentType,
      notes: row.notes,
      expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toPlacement(row: {
    id: string;
    submissionId: string;
    offerId: string | null;
    candidateId: string;
    jobId: string;
    startDate: Date | null;
    endDate: Date | null;
    createdAt: Date;
    submission: {
      candidate: { firstName: string; lastName: string };
      job: { title: string };
    };
  }): PlacementRecord {
    return {
      id: row.id,
      submissionId: row.submissionId,
      offerId: row.offerId,
      candidateId: row.candidateId,
      candidateName: `${row.submission.candidate.firstName} ${row.submission.candidate.lastName}`,
      jobId: row.jobId,
      jobTitle: row.submission.job.title,
      startDate: this.isoDate(row.startDate),
      endDate: this.isoDate(row.endDate),
      createdAt: row.createdAt.toISOString(),
    };
  }

  private parseCriteria(value: unknown): ScorecardCriterion[] {
    if (!Array.isArray(value) || value.length === 0) {
      return DEFAULT_CRITERIA;
    }
    const parsed = value
      .map((item) => {
        if (!item || typeof item !== 'object') {
          return null;
        }
        const row = item as Record<string, unknown>;
        const key = this.optionalString(row.key);
        const label = this.optionalString(row.label);
        const maxScore = this.optionalInt(row.maxScore) ?? 5;
        if (!key || !label) {
          return null;
        }
        return { key, label, maxScore };
      })
      .filter((item): item is ScorecardCriterion => item !== null);
    return parsed.length ? parsed : DEFAULT_CRITERIA;
  }

  private parseScores(value: unknown): Record<string, number> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return {};
    }
    const scores: Record<string, number> = {};
    for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) {
        scores[key] = parsed;
      }
    }
    return scores;
  }

  private parseIdList(value: unknown): string[] {
    if (!Array.isArray(value)) {
      return [];
    }
    return value
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter((item) => item.length > 0);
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

  private requireDate(value: unknown, field: string) {
    const parsed = this.parseDate(value);
    if (!parsed) {
      throw validationError(`${field} is required.`);
    }
    return parsed;
  }

  private isoDate(value: Date | null) {
    return value ? value.toISOString().slice(0, 10) : null;
  }
}
