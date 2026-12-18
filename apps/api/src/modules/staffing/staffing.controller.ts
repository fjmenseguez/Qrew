import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { FEATURE_KEYS, MODULE_KEYS, PERMISSIONS } from '@qrew/types';
import { AuthGuard } from '../../common/auth.guard.js';
import { CurrentContext } from '../../common/current-context.js';
import { FeatureGuard, RequireFeature } from '../../common/feature.guard.js';
import { ModuleGuard, RequireModule } from '../../common/module.guard.js';
import { PermissionGuard, RequirePermission } from '../../common/permission.guard.js';
import type { RequestContext } from '../../common/request-context.js';
import { ApiSessionAuth } from '../../common/swagger.js';
import { StaffingService } from './staffing.service.js';

@ApiTags('staffing')
@ApiSessionAuth()
@Controller('staffing')
@UseGuards(AuthGuard, ModuleGuard, PermissionGuard, FeatureGuard)
@RequireModule(MODULE_KEYS.STAFFING)
export class StaffingController {
  constructor(@Inject(StaffingService) private readonly staffing: StaffingService) {}

  @Get('snapshot')
  @RequirePermission(PERMISSIONS.STAFFING_READ)
  @ApiOperation({ summary: 'Open requests, allocations and bench counts' })
  async snapshot(@CurrentContext() context: RequestContext) {
    return { data: await this.staffing.snapshot(context.organizationId) };
  }

  @Get('requests')
  @RequirePermission(PERMISSIONS.STAFFING_READ)
  @ApiOperation({ summary: 'List staffing requests' })
  listRequests(
    @CurrentContext() context: RequestContext,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.staffing.listRequests(context.organizationId, { q, status, page, pageSize });
  }

  @Post('requests')
  @RequirePermission(PERMISSIONS.STAFFING_WRITE)
  @ApiOperation({ summary: 'Create a staffing request' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['title'],
      properties: {
        title: { type: 'string', example: 'Platform squad — Staff Engineer' },
        sourceType: { type: 'string', example: 'MANUAL' },
        sourceId: { type: 'string', format: 'uuid' },
        seniority: { type: 'string' },
        timezone: { type: 'string' },
        roleCount: { type: 'number', example: 1 },
        allocationPercent: { type: 'number', example: 100 },
        startDate: { type: 'string', format: 'date' },
        endDate: { type: 'string', format: 'date' },
        notes: { type: 'string' },
      },
    },
  })
  async createRequest(@CurrentContext() context: RequestContext, @Body() body: Record<string, unknown>) {
    return { data: await this.staffing.createRequest(context.organizationId, context.userId, body, context.modules) };
  }

  @Get('requests/:id')
  @RequirePermission(PERMISSIONS.STAFFING_READ)
  @ApiOperation({ summary: 'Get a staffing request' })
  async getRequest(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.staffing.getRequest(context.organizationId, id, context.modules) };
  }

  @Patch('requests/:id')
  @RequirePermission(PERMISSIONS.STAFFING_WRITE)
  @ApiOperation({ summary: 'Update a staffing request' })
  async updateRequest(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.staffing.updateRequest(context.organizationId, context.userId, id, body, context.modules),
    };
  }

  @Post('requests/:id/requirements')
  @RequirePermission(PERMISSIONS.STAFFING_WRITE)
  @ApiOperation({ summary: 'Add a skill requirement' })
  async addRequirement(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.staffing.addRequirement(context.organizationId, context.userId, id, body, context.modules),
    };
  }

  @Delete('requests/:id/requirements/:requirementId')
  @RequirePermission(PERMISSIONS.STAFFING_WRITE)
  @ApiOperation({ summary: 'Remove a skill requirement' })
  async removeRequirement(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Param('requirementId') requirementId: string,
  ) {
    return {
      data: await this.staffing.removeRequirement(context.organizationId, id, requirementId, context.modules),
    };
  }

  @Get('requests/:id/matches')
  @RequirePermission(PERMISSIONS.STAFFING_READ)
  @RequireFeature(FEATURE_KEYS.STAFFING_MATCHING)
  @ApiOperation({ summary: 'Deterministic talent matches for a request' })
  async matches(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.staffing.matches(context.organizationId, id, context.features) };
  }

  @Get('allocations')
  @RequirePermission(PERMISSIONS.STAFFING_READ)
  @ApiOperation({ summary: 'List allocations' })
  async listAllocations(
    @CurrentContext() context: RequestContext,
    @Query('talentProfileId') talentProfileId?: string,
    @Query('requestId') requestId?: string,
    @Query('projectId') projectId?: string,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.staffing.listAllocations(context.organizationId, context.modules, {
      talentProfileId,
      requestId,
      projectId,
      q,
      status,
      page,
      pageSize,
    });
  }

  @Post('allocations')
  @RequirePermission(PERMISSIONS.STAFFING_WRITE)
  @ApiOperation({ summary: 'Create an allocation' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['talentProfileId', 'startDate', 'percent'],
      properties: {
        talentProfileId: { type: 'string', format: 'uuid' },
        requestId: { type: 'string', format: 'uuid' },
        projectId: { type: 'string', format: 'uuid' },
        startDate: { type: 'string', format: 'date' },
        endDate: { type: 'string', format: 'date' },
        percent: { type: 'number', example: 50 },
        overrideOverlap: { type: 'boolean' },
      },
    },
  })
  async createAllocation(@CurrentContext() context: RequestContext, @Body() body: Record<string, unknown>) {
    return {
      data: await this.staffing.createAllocation(
        context.organizationId,
        context.userId,
        context.permissions,
        context.modules,
        body,
      ),
    };
  }

  @Patch('allocations/:id')
  @RequirePermission(PERMISSIONS.STAFFING_WRITE)
  @ApiOperation({ summary: 'Update or end an allocation' })
  async updateAllocation(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.staffing.updateAllocation(
        context.organizationId,
        context.userId,
        id,
        context.permissions,
        context.modules,
        body,
      ),
    };
  }

  @Get('people/:id/availability')
  @RequirePermission(PERMISSIONS.STAFFING_READ)
  @ApiOperation({ summary: 'Get talent availability' })
  async getAvailability(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.staffing.getAvailability(context.organizationId, id) };
  }

  @Patch('people/:id/availability')
  @RequirePermission(PERMISSIONS.STAFFING_WRITE)
  @ApiOperation({ summary: 'Update talent availability' })
  async updateAvailability(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.staffing.updateAvailability(context.organizationId, context.userId, id, body),
    };
  }

  @Get('bench')
  @RequirePermission(PERMISSIONS.STAFFING_READ)
  @RequireFeature(FEATURE_KEYS.STAFFING_BENCH)
  @ApiOperation({ summary: 'Bench and available talent' })
  async bench(@CurrentContext() context: RequestContext) {
    return { data: await this.staffing.bench(context.organizationId, context.modules, context.features) };
  }

  @Get('forecast')
  @RequirePermission(PERMISSIONS.STAFFING_READ)
  @RequireFeature(FEATURE_KEYS.STAFFING_FORECAST)
  @ApiOperation({ summary: 'Capacity vs demand for the next eight weeks' })
  async forecast(@CurrentContext() context: RequestContext) {
    return { data: await this.staffing.forecast(context.organizationId, context.features) };
  }
}
