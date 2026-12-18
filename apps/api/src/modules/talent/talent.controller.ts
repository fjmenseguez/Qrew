import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { FEATURE_KEYS, MODULE_KEYS, PERMISSIONS } from '@qrew/types';
import { AuthGuard } from '../../common/auth.guard.js';
import { CurrentContext } from '../../common/current-context.js';
import { FeatureGuard, RequireFeature } from '../../common/feature.guard.js';
import { ModuleGuard, RequireModule } from '../../common/module.guard.js';
import { PermissionGuard, RequirePermission } from '../../common/permission.guard.js';
import type { RequestContext } from '../../common/request-context.js';
import { ApiSessionAuth } from '../../common/swagger.js';
import { TalentService } from './talent.service.js';

@ApiTags('talent')
@ApiSessionAuth()
@Controller('talent')
@UseGuards(AuthGuard, ModuleGuard, PermissionGuard, FeatureGuard)
@RequireModule(MODULE_KEYS.TALENT)
export class TalentController {
  constructor(@Inject(TalentService) private readonly talent: TalentService) {}

  @Get('snapshot')
  @RequirePermission(PERMISSIONS.TALENT_READ)
  async snapshot(@CurrentContext() context: RequestContext) {
    return { data: await this.talent.snapshot(context.organizationId) };
  }

  @Get('matrix')
  @RequirePermission(PERMISSIONS.TALENT_READ)
  @RequireFeature(FEATURE_KEYS.TALENT_SKILLS)
  async matrix(@CurrentContext() context: RequestContext, @Query('department') department?: string) {
    return { data: await this.talent.matrix(context.organizationId, context.features, { department }) };
  }

  @Get('cycles')
  @RequirePermission(PERMISSIONS.TALENT_READ)
  @RequireFeature(FEATURE_KEYS.TALENT_PERFORMANCE)
  async listCycles(@CurrentContext() context: RequestContext) {
    return { data: await this.talent.listCycles(context.organizationId, context.features) };
  }

  @Post('cycles')
  @RequirePermission(PERMISSIONS.TALENT_PERFORMANCE_MANAGE)
  @RequireFeature(FEATURE_KEYS.TALENT_PERFORMANCE)
  async createCycle(@CurrentContext() context: RequestContext, @Body() body: Record<string, unknown>) {
    return { data: await this.talent.createCycle(context.organizationId, context.userId, context.features, body) };
  }

  @Get('cycles/:id')
  @RequirePermission(PERMISSIONS.TALENT_READ)
  @RequireFeature(FEATURE_KEYS.TALENT_PERFORMANCE)
  async getCycle(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.talent.getCycle(context.organizationId, id, context.features) };
  }

  @Patch('cycles/:id')
  @RequirePermission(PERMISSIONS.TALENT_PERFORMANCE_MANAGE)
  @RequireFeature(FEATURE_KEYS.TALENT_PERFORMANCE)
  async updateCycle(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.talent.updateCycle(context.organizationId, context.userId, id, context.features, body),
    };
  }

  @Post('cycles/:id/reviews')
  @RequirePermission(PERMISSIONS.TALENT_WRITE)
  @RequireFeature(FEATURE_KEYS.TALENT_PERFORMANCE)
  async upsertReview(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.talent.upsertReview(context.organizationId, context.userId, id, context.features, body),
    };
  }

  @Patch('reviews/:id')
  @RequirePermission(PERMISSIONS.TALENT_WRITE)
  @RequireFeature(FEATURE_KEYS.TALENT_PERFORMANCE)
  async updateReview(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.talent.updateReview(context.organizationId, context.userId, id, context.features, body),
    };
  }

  @Get('people')
  @RequirePermission(PERMISSIONS.TALENT_READ)
  listPeople(
    @CurrentContext() context: RequestContext,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('department') department?: string,
    @Query('employmentType') employmentType?: string,
    @Query('location') location?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.talent.listPeople(context.organizationId, context.userId, {
      q,
      status,
      department,
      employmentType,
      location,
      page,
      pageSize,
    });
  }

  @Post('people')
  @RequirePermission(PERMISSIONS.TALENT_WRITE)
  async createPerson(@CurrentContext() context: RequestContext, @Body() body: Record<string, unknown>) {
    return {
      data: await this.talent.createPerson(context.organizationId, context.userId, body, context.roles),
    };
  }

  @Get('people/:id')
  @RequirePermission(PERMISSIONS.TALENT_READ)
  async getPerson(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.talent.getPerson(context.organizationId, id, context.roles) };
  }

  @Patch('people/:id')
  @RequirePermission(PERMISSIONS.TALENT_WRITE)
  async updatePerson(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.talent.updatePerson(context.organizationId, context.userId, id, body, context.roles),
    };
  }

  @Delete('people/:id')
  @RequirePermission(PERMISSIONS.TALENT_WRITE)
  async archivePerson(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.talent.archivePerson(context.organizationId, context.userId, id) };
  }

  @Post('people/:id/skills')
  @RequirePermission(PERMISSIONS.TALENT_WRITE)
  @RequireFeature(FEATURE_KEYS.TALENT_SKILLS)
  async addSkill(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return { data: await this.talent.addSkill(context.organizationId, context.userId, id, context.features, body) };
  }

  @Patch('people/:id/skills/:skillId')
  @RequirePermission(PERMISSIONS.TALENT_WRITE)
  @RequireFeature(FEATURE_KEYS.TALENT_SKILLS)
  async updateSkill(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Param('skillId') skillId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.talent.updateSkill(
        context.organizationId,
        context.userId,
        id,
        skillId,
        context.features,
        body,
      ),
    };
  }

  @Delete('people/:id/skills/:skillId')
  @RequirePermission(PERMISSIONS.TALENT_WRITE)
  @RequireFeature(FEATURE_KEYS.TALENT_SKILLS)
  async removeSkill(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Param('skillId') skillId: string,
  ) {
    return {
      data: await this.talent.removeSkill(context.organizationId, context.userId, id, skillId, context.features),
    };
  }

  @Post('people/:id/skills/:skillId/assessments')
  @RequirePermission(PERMISSIONS.TALENT_WRITE)
  @RequireFeature(FEATURE_KEYS.TALENT_ASSESSMENTS)
  async addAssessment(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Param('skillId') skillId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.talent.addAssessment(
        context.organizationId,
        context.userId,
        id,
        skillId,
        context.features,
        body,
      ),
    };
  }

  @Post('people/:id/certifications')
  @RequirePermission(PERMISSIONS.TALENT_WRITE)
  async addCertification(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return { data: await this.talent.addCertification(context.organizationId, context.userId, id, body) };
  }

  @Delete('people/:id/certifications/:certificationId')
  @RequirePermission(PERMISSIONS.TALENT_WRITE)
  async archiveCertification(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Param('certificationId') certificationId: string,
  ) {
    return {
      data: await this.talent.archiveCertification(context.organizationId, context.userId, id, certificationId),
    };
  }

  @Post('people/:id/goals')
  @RequirePermission(PERMISSIONS.TALENT_WRITE)
  @RequireFeature(FEATURE_KEYS.TALENT_CAREER)
  async addGoal(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.talent.addCareerGoal(context.organizationId, context.userId, id, context.features, body),
    };
  }

  @Patch('people/:id/goals/:goalId')
  @RequirePermission(PERMISSIONS.TALENT_WRITE)
  @RequireFeature(FEATURE_KEYS.TALENT_CAREER)
  async updateGoal(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Param('goalId') goalId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.talent.updateCareerGoal(
        context.organizationId,
        context.userId,
        id,
        goalId,
        context.features,
        body,
      ),
    };
  }

  @Post('people/:id/events')
  @RequirePermission(PERMISSIONS.TALENT_WRITE)
  @RequireFeature(FEATURE_KEYS.TALENT_CAREER)
  async addEvent(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.talent.addCareerEvent(context.organizationId, context.userId, id, context.features, body),
    };
  }
}
