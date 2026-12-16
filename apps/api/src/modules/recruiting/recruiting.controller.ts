import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { MODULE_KEYS, PERMISSIONS } from '@qrew/types';
import type { Response } from 'express';
import { validationError } from '../../common/app.exception.js';
import { AuthGuard } from '../../common/auth.guard.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.guard.js';
import { CurrentContext } from '../../common/current-context.js';
import { ModuleGuard, RequireModule } from '../../common/module.guard.js';
import { PermissionGuard, RequirePermission } from '../../common/permission.guard.js';
import type { RequestContext } from '../../common/request-context.js';
import { ApiSessionAuth } from '../../common/swagger.js';
import { HiringService } from './hiring.service.js';
import { contentDisposition, MAX_RESUME_BYTES } from './resume-file.js';
import { ResumeFileService } from './resume-file.service.js';
import { RecruitingService } from './recruiting.service.js';

@ApiTags('recruiting')
@ApiSessionAuth()
@Controller('recruiting')
@UseGuards(AuthGuard, ModuleGuard, PermissionGuard)
@RequireModule(MODULE_KEYS.RECRUITING)
export class RecruitingController {
  constructor(
    @Inject(RecruitingService) private readonly recruiting: RecruitingService,
    @Inject(HiringService) private readonly hiring: HiringService,
    @Inject(ResumeFileService) private readonly resumeFiles: ResumeFileService,
  ) {}

  @Get('ping')
  ping() {
    return { data: { ok: true, module: MODULE_KEYS.RECRUITING } };
  }

  @Get('pipeline')
  @RequirePermission(PERMISSIONS.SUBMISSIONS_READ)
  async pipeline(@CurrentContext() context: RequestContext) {
    return { data: await this.recruiting.listPipeline(context.organizationId) };
  }

  @Put('pipeline')
  @RequirePermission(PERMISSIONS.PIPELINE_MANAGE)
  async replacePipeline(
    @CurrentContext() context: RequestContext,
    @Body() body: { stages?: Array<{ key?: string; name?: string; rail?: string }> },
  ) {
    return {
      data: await this.recruiting.replacePipeline(
        context.organizationId,
        context.userId,
        body.stages ?? [],
      ),
    };
  }

  @Get('candidates')
  @RequirePermission(PERMISSIONS.CANDIDATES_READ)
  listCandidates(
    @CurrentContext() context: RequestContext,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.recruiting.listCandidates(context.organizationId, { q, status, page, pageSize });
  }

  @Post('candidates')
  @RequirePermission(PERMISSIONS.CANDIDATES_WRITE)
  async createCandidate(
    @CurrentContext() context: RequestContext,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.recruiting.createCandidate(context.organizationId, context.userId, body),
    };
  }

  @Post('candidates/import')
  @RequirePermission(PERMISSIONS.CANDIDATES_WRITE)
  async importCandidate(
    @CurrentContext() context: RequestContext,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.recruiting.importCandidate(context.organizationId, context.userId, body),
    };
  }

  @Get('candidates/:id')
  @RequirePermission(PERMISSIONS.CANDIDATES_READ)
  async getCandidate(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.recruiting.getCandidate(context.organizationId, id) };
  }

  @Patch('candidates/:id')
  @RequirePermission(PERMISSIONS.CANDIDATES_WRITE)
  async updateCandidate(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.recruiting.updateCandidate(
        context.organizationId,
        context.userId,
        id,
        body,
      ),
    };
  }

  @Delete('candidates/:id')
  @RequirePermission(PERMISSIONS.CANDIDATES_WRITE)
  async archiveCandidate(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return {
      data: await this.recruiting.archiveCandidate(context.organizationId, context.userId, id),
    };
  }

  @Post('candidates/:id/experiences')
  @RequirePermission(PERMISSIONS.CANDIDATES_WRITE)
  async addExperience(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.recruiting.addExperience(context.organizationId, context.userId, id, body),
    };
  }

  @Delete('candidates/:id/experiences/:experienceId')
  @RequirePermission(PERMISSIONS.CANDIDATES_WRITE)
  async removeExperience(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Param('experienceId') experienceId: string,
  ) {
    return {
      data: await this.recruiting.removeExperience(
        context.organizationId,
        context.userId,
        id,
        experienceId,
      ),
    };
  }

  @Post('candidates/:id/education')
  @RequirePermission(PERMISSIONS.CANDIDATES_WRITE)
  async addEducation(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.recruiting.addEducation(context.organizationId, context.userId, id, body),
    };
  }

  @Delete('candidates/:id/education/:educationId')
  @RequirePermission(PERMISSIONS.CANDIDATES_WRITE)
  async removeEducation(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Param('educationId') educationId: string,
  ) {
    return {
      data: await this.recruiting.removeEducation(
        context.organizationId,
        context.userId,
        id,
        educationId,
      ),
    };
  }

  @Post('candidates/:id/skills')
  @RequirePermission(PERMISSIONS.CANDIDATES_WRITE)
  async addSkill(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.recruiting.addSkill(context.organizationId, context.userId, id, body),
    };
  }

  @Delete('candidates/:id/skills/:skillId')
  @RequirePermission(PERMISSIONS.CANDIDATES_WRITE)
  async removeSkill(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Param('skillId') skillId: string,
  ) {
    return {
      data: await this.recruiting.removeSkill(context.organizationId, context.userId, id, skillId),
    };
  }

  @Post('candidates/:id/resumes')
  @RequirePermission(PERMISSIONS.CANDIDATES_WRITE)
  async addResume(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: { fileName?: string; mimeType?: string; textContent?: string; isPrimary?: boolean },
  ) {
    return {
      data: await this.recruiting.addResume(context.organizationId, context.userId, id, body),
    };
  }

  @Post('candidates/:id/resumes/file')
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 20, windowSeconds: 60, keyPrefix: 'recruiting:resume-upload' })
  @RequirePermission(PERMISSIONS.CANDIDATES_WRITE)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_RESUME_BYTES, files: 1 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary', description: 'PDF or DOCX, up to 10 MB' },
        isPrimary: { type: 'boolean' },
      },
    },
  })
  @ApiOperation({ summary: 'Upload an original resume file to the organization storage' })
  async uploadResumeFile(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: { isPrimary?: string },
  ) {
    if (!file) {
      throw validationError('Attach a PDF or DOCX resume in the "file" field.');
    }
    await this.resumeFiles.upload(
      context.organizationId,
      context.userId,
      id,
      { originalName: file.originalname, buffer: file.buffer },
      { isPrimary: body.isPrimary === 'true' },
    );
    return { data: await this.recruiting.getCandidate(context.organizationId, id) };
  }

  @Get('candidates/:id/resumes/:resumeId/file')
  @RequirePermission(PERMISSIONS.CANDIDATES_READ)
  @ApiOperation({ summary: 'Download an original resume file' })
  async downloadResumeFile(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Param('resumeId') resumeId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.resumeFiles.download(context.organizationId, context.userId, id, resumeId);
    res.setHeader('Cache-Control', 'private, no-store');
    return new StreamableFile(file.stream, {
      type: file.mimeType,
      disposition: contentDisposition(file.fileName),
      length: file.sizeBytes ?? undefined,
    });
  }

  @Delete('candidates/:id/resumes/:resumeId')
  @RequirePermission(PERMISSIONS.CANDIDATES_WRITE)
  @ApiOperation({ summary: 'Delete a candidate resume (and its stored file if any)' })
  async deleteResume(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Param('resumeId') resumeId: string,
  ) {
    await this.resumeFiles.remove(context.organizationId, context.userId, id, resumeId);
    return { data: await this.recruiting.getCandidate(context.organizationId, id) };
  }

  @Get('jobs')
  @RequirePermission(PERMISSIONS.JOBS_READ)
  listJobs(
    @CurrentContext() context: RequestContext,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('accountId') accountId?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.recruiting.listJobs(context.organizationId, { q, status, accountId, page, pageSize });
  }

  @Post('jobs')
  @RequirePermission(PERMISSIONS.JOBS_WRITE)
  async createJob(@CurrentContext() context: RequestContext, @Body() body: Record<string, unknown>) {
    return { data: await this.recruiting.createJob(context.organizationId, context.userId, body) };
  }

  @Get('jobs/:id')
  @RequirePermission(PERMISSIONS.JOBS_READ)
  async getJob(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.recruiting.getJob(context.organizationId, id) };
  }

  @Patch('jobs/:id')
  @RequirePermission(PERMISSIONS.JOBS_WRITE)
  async updateJob(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.recruiting.updateJob(context.organizationId, context.userId, id, body),
    };
  }

  @Delete('jobs/:id')
  @RequirePermission(PERMISSIONS.JOBS_WRITE)
  async archiveJob(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.recruiting.archiveJob(context.organizationId, context.userId, id) };
  }

  @Post('jobs/:id/requirements')
  @RequirePermission(PERMISSIONS.JOBS_WRITE)
  async addRequirement(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.recruiting.addRequirement(context.organizationId, context.userId, id, body),
    };
  }

  @Delete('jobs/:id/requirements/:requirementId')
  @RequirePermission(PERMISSIONS.JOBS_WRITE)
  async removeRequirement(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Param('requirementId') requirementId: string,
  ) {
    return {
      data: await this.recruiting.removeRequirement(
        context.organizationId,
        context.userId,
        id,
        requirementId,
      ),
    };
  }

  @Get('jobs/:id/submissions')
  @RequirePermission(PERMISSIONS.SUBMISSIONS_READ)
  async jobSubmissions(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.recruiting.listSubmissions(context.organizationId, { jobId: id }) };
  }

  @Get('submissions')
  @RequirePermission(PERMISSIONS.SUBMISSIONS_READ)
  async submissions(@CurrentContext() context: RequestContext, @Query('jobId') jobId?: string) {
    return { data: await this.recruiting.listSubmissions(context.organizationId, { jobId }) };
  }

  @Post('submissions')
  @RequirePermission(PERMISSIONS.SUBMISSIONS_WRITE)
  async createSubmission(
    @CurrentContext() context: RequestContext,
    @Body() body: { candidateId?: string; jobId?: string },
  ) {
    return {
      data: await this.recruiting.createSubmission(context.organizationId, context.userId, body),
    };
  }

  @Patch('submissions/:id')
  @RequirePermission(PERMISSIONS.SUBMISSIONS_WRITE)
  async moveSubmission(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: { stageKey?: string },
  ) {
    return {
      data: await this.recruiting.moveSubmission(
        context.organizationId,
        context.userId,
        id,
        body.stageKey,
      ),
    };
  }

  @Get('views')
  @RequirePermission(PERMISSIONS.CANDIDATES_READ)
  async views(@CurrentContext() context: RequestContext) {
    return { data: await this.recruiting.listViews(context.organizationId, context.userId) };
  }

  @Post('views')
  @RequirePermission(PERMISSIONS.CANDIDATES_READ)
  async createView(
    @CurrentContext() context: RequestContext,
    @Body() body: { name?: string; filters?: { q?: string; status?: string } },
  ) {
    return { data: await this.recruiting.createView(context.organizationId, context.userId, body) };
  }

  @Delete('views/:id')
  @RequirePermission(PERMISSIONS.CANDIDATES_READ)
  async deleteView(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.recruiting.deleteView(context.organizationId, context.userId, id) };
  }

  @Get('interview-templates')
  @RequirePermission(PERMISSIONS.INTERVIEWS_READ)
  async listInterviewTemplates(@CurrentContext() context: RequestContext) {
    return { data: await this.hiring.listTemplates(context.organizationId) };
  }

  @Post('interview-templates')
  @RequirePermission(PERMISSIONS.INTERVIEWS_WRITE)
  async createInterviewTemplate(
    @CurrentContext() context: RequestContext,
    @Body() body: Record<string, unknown>,
  ) {
    return { data: await this.hiring.createTemplate(context.organizationId, body) };
  }

  @Get('interviews')
  @RequirePermission(PERMISSIONS.INTERVIEWS_READ)
  async listInterviews(@CurrentContext() context: RequestContext) {
    return { data: await this.hiring.listInterviews(context.organizationId) };
  }

  @Post('interviews')
  @RequirePermission(PERMISSIONS.INTERVIEWS_WRITE)
  async createInterview(
    @CurrentContext() context: RequestContext,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.hiring.createInterview(context.organizationId, context.userId, body),
    };
  }

  @Get('interviews/:id')
  @RequirePermission(PERMISSIONS.INTERVIEWS_READ)
  async getInterview(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.hiring.getInterview(context.organizationId, id) };
  }

  @Patch('interviews/:id')
  @RequirePermission(PERMISSIONS.INTERVIEWS_WRITE)
  async updateInterview(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.hiring.updateInterview(context.organizationId, context.userId, id, body),
    };
  }

  @Post('interviews/:id/complete')
  @RequirePermission(PERMISSIONS.INTERVIEWS_WRITE)
  async completeInterview(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return {
      data: await this.hiring.completeInterview(context.organizationId, context.userId, id),
    };
  }

  @Post('interviews/:id/feedback')
  @RequirePermission(PERMISSIONS.INTERVIEWS_WRITE)
  async addInterviewFeedback(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.hiring.addFeedback(context.organizationId, context.userId, id, body),
    };
  }

  @Get('offers')
  @RequirePermission(PERMISSIONS.OFFERS_READ)
  async listOffers(@CurrentContext() context: RequestContext) {
    return { data: await this.hiring.listOffers(context.organizationId, context.permissions) };
  }

  @Post('offers')
  @RequirePermission(PERMISSIONS.OFFERS_WRITE)
  async createOffer(@CurrentContext() context: RequestContext, @Body() body: Record<string, unknown>) {
    return {
      data: await this.hiring.createOffer(
        context.organizationId,
        context.userId,
        context.permissions,
        body,
      ),
    };
  }

  @Get('offers/:id')
  @RequirePermission(PERMISSIONS.OFFERS_READ)
  async getOffer(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.hiring.getOffer(context.organizationId, id, context.permissions) };
  }

  @Patch('offers/:id')
  @RequirePermission(PERMISSIONS.OFFERS_WRITE)
  async updateOffer(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.hiring.updateOffer(
        context.organizationId,
        context.userId,
        id,
        context.permissions,
        body,
      ),
    };
  }

  @Post('offers/:id/transition')
  @RequirePermission(PERMISSIONS.OFFERS_WRITE)
  async transitionOffer(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: { status?: string },
  ) {
    return {
      data: await this.hiring.transitionOffer(
        context.organizationId,
        context.userId,
        id,
        context.permissions,
        body.status,
      ),
    };
  }

  @Get('placements')
  @RequirePermission(PERMISSIONS.PLACEMENTS_READ)
  async listPlacements(@CurrentContext() context: RequestContext) {
    return { data: await this.hiring.listPlacements(context.organizationId) };
  }

  @Get('placements/:id')
  @RequirePermission(PERMISSIONS.PLACEMENTS_READ)
  async getPlacement(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.hiring.getPlacement(context.organizationId, id) };
  }
}
