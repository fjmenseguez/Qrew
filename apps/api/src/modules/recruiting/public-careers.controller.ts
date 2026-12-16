import { Body, Controller, Get, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { MODULE_KEYS, PERMISSIONS } from '@qrew/types';
import { notFound, validationError } from '../../common/app.exception.js';
import { AuthGuard } from '../../common/auth.guard.js';
import { CurrentContext } from '../../common/current-context.js';
import { newId } from '../../common/ids.js';
import { ModuleGuard, RequireModule } from '../../common/module.guard.js';
import { PermissionGuard, RequirePermission } from '../../common/permission.guard.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.guard.js';
import type { RequestContext } from '../../common/request-context.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';

@ApiTags('published-jobs')
@ApiCookieAuth()
@ApiSecurity('apiKey')
@Controller('public/careers')
@UseGuards(AuthGuard, ModuleGuard, PermissionGuard)
@RequireModule(MODULE_KEYS.RECRUITING)
export class PublicCareersController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private async resolveOrg(organizationId: string, slug: string) {
    const org = await this.prisma.organization.findFirst({
      where: {
        id: organizationId,
        slug: slug.trim().toLowerCase(),
        status: 'ACTIVE',
      },
      select: { id: true, name: true, slug: true },
    });
    if (!org) {
      throw notFound('Published job openings not found for this organization.');
    }
    return org;
  }

  @Get(':slug')
  @RequirePermission(PERMISSIONS.JOBS_READ)
  @ApiOperation({
    summary: 'List published open jobs (requires session cookie for internal apps or X-Api-Key for external services)',
  })
  async list(@CurrentContext() context: RequestContext, @Param('slug') slug: string) {
    const org = await this.resolveOrg(context.organizationId, slug);
    const jobs = await this.prisma.job.findMany({
      where: {
        organizationId: org.id,
        status: 'OPEN',
        isPublished: true,
        deletedAt: null,
      },
      include: { requirements: { include: { skill: true } } },
      orderBy: [{ publishedAt: 'desc' }, { updatedAt: 'desc' }],
    });

    return {
      data: {
        organization: { name: org.name, slug: org.slug },
        jobs: jobs.map((job) => ({
          id: job.id,
          title: job.title,
          description: job.description,
          employmentType: job.employmentType,
          location: job.location,
          remoteType: job.remoteType,
          openings: job.openings,
          compensationMin: job.compensationMin,
          compensationMax: job.compensationMax,
          currency: job.currency,
          publishedAt: job.publishedAt ? job.publishedAt.toISOString() : null,
          requirements: job.requirements.map((r) => ({ name: r.skill.name, priority: r.priority })),
        })),
      },
    };
  }

  @Get(':slug/jobs/:jobId')
  @RequirePermission(PERMISSIONS.JOBS_READ)
  @ApiOperation({
    summary: 'Get a single published open job (requires session cookie or X-Api-Key)',
  })
  async detail(
    @CurrentContext() context: RequestContext,
    @Param('slug') slug: string,
    @Param('jobId') jobId: string,
  ) {
    const org = await this.resolveOrg(context.organizationId, slug);
    const job = await this.prisma.job.findFirst({
      where: {
        id: jobId,
        organizationId: org.id,
        status: 'OPEN',
        isPublished: true,
        deletedAt: null,
      },
      include: { requirements: { include: { skill: true } } },
    });
    if (!job) {
      throw notFound('Job not found or not published.');
    }
    return {
      data: {
        organization: { name: org.name, slug: org.slug },
        job: {
          id: job.id,
          title: job.title,
          description: job.description,
          employmentType: job.employmentType,
          location: job.location,
          remoteType: job.remoteType,
          openings: job.openings,
          compensationMin: job.compensationMin,
          compensationMax: job.compensationMax,
          currency: job.currency,
          publishedAt: job.publishedAt ? job.publishedAt.toISOString() : null,
          requirements: job.requirements.map((r) => ({ name: r.skill.name, priority: r.priority })),
        },
      },
    };
  }

  @Post(':slug/jobs/:jobId/apply')
  @RequirePermission(PERMISSIONS.CANDIDATES_WRITE)
  @UseGuards(RateLimitGuard)
  @RateLimit({ keyPrefix: 'public-apply', limit: 20, windowSeconds: 600 })
  @ApiOperation({
    summary: 'Submit an application to a published open job (requires session cookie or X-Api-Key)',
  })
  async apply(
    @CurrentContext() context: RequestContext,
    @Param('slug') slug: string,
    @Param('jobId') jobId: string,
    @Body()
    body: {
      firstName?: string;
      lastName?: string;
      email?: string;
      phone?: string;
      linkedinUrl?: string;
      notes?: string;
    },
  ) {
    const org = await this.resolveOrg(context.organizationId, slug);
    const job = await this.prisma.job.findFirst({
      where: {
        id: jobId,
        organizationId: org.id,
        status: 'OPEN',
        isPublished: true,
        deletedAt: null,
      },
      select: { id: true, title: true },
    });
    if (!job) {
      throw notFound('Job not found or not accepting applications.');
    }

    const firstName = body.firstName?.trim() ?? '';
    const lastName = body.lastName?.trim() ?? '';
    const email = body.email?.trim().toLowerCase() ?? '';
    if (!firstName || !lastName || !email || !email.includes('@')) {
      throw validationError('First name, last name, and a valid email are required.');
    }

    const firstStage = await this.prisma.submissionPipelineStage.findFirst({
      where: { organizationId: org.id },
      orderBy: { sortOrder: 'asc' },
      select: { key: true },
    });
    const stageKey = firstStage?.key ?? 'sourced';

    const existingCandidate = await this.prisma.candidate.findFirst({
      where: { organizationId: org.id, email, deletedAt: null },
      select: { id: true },
    });

    const candidateId = existingCandidate?.id ?? newId();
    if (!existingCandidate) {
      await this.prisma.candidate.create({
        data: {
          id: candidateId,
          organizationId: org.id,
          firstName,
          lastName,
          email,
          phone: body.phone?.trim() || null,
          linkedinUrl: body.linkedinUrl?.trim() || null,
          source: 'Careers API',
        },
      });
    }

    if (body.notes?.trim()) {
      await this.prisma.candidateResume.create({
        data: {
          id: newId(),
          candidateId,
          fileName: 'application-note.txt',
          mimeType: 'text/plain',
          textContent: body.notes.trim(),
          isPrimary: false,
        },
      });
    }

    const existingSubmission = await this.prisma.submission.findFirst({
      where: { organizationId: org.id, jobId: job.id, candidateId },
      select: { id: true },
    });
    if (existingSubmission) {
      return { data: { applied: true, submissionId: existingSubmission.id } };
    }

    const submissionId = newId();
    await this.prisma.submission.create({
      data: {
        id: submissionId,
        organizationId: org.id,
        jobId: job.id,
        candidateId,
        stageKey,
      },
    });

    return { data: { applied: true, submissionId } };
  }
}
