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
import { DeliveryService } from './delivery.service.js';

@ApiTags('delivery')
@ApiSessionAuth()
@Controller('delivery')
@UseGuards(AuthGuard, ModuleGuard, PermissionGuard, FeatureGuard)
@RequireModule(MODULE_KEYS.DELIVERY)
export class DeliveryController {
  constructor(@Inject(DeliveryService) private readonly delivery: DeliveryService) {}

  @Get('snapshot')
  @RequirePermission(PERMISSIONS.DELIVERY_READ)
  @ApiOperation({ summary: 'Active projects, risk and overdue milestones' })
  async snapshot(@CurrentContext() context: RequestContext) {
    return { data: await this.delivery.snapshot(context.organizationId) };
  }

  @Get('projects')
  @RequirePermission(PERMISSIONS.DELIVERY_READ)
  @ApiOperation({ summary: 'List delivery projects' })
  list(
    @CurrentContext() context: RequestContext,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.delivery.listProjects(context.organizationId, { q, status, page, pageSize });
  }

  @Post('projects')
  @RequirePermission(PERMISSIONS.DELIVERY_WRITE)
  @ApiOperation({ summary: 'Create a delivery project' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string', example: 'Acme platform engagement' },
        accountId: { type: 'string', format: 'uuid' },
        billingModel: { type: 'string', example: 'TIME_AND_MATERIAL' },
        status: { type: 'string', example: 'ACTIVE' },
        startDate: { type: 'string', format: 'date' },
        endDate: { type: 'string', format: 'date' },
      },
    },
  })
  async create(@CurrentContext() context: RequestContext, @Body() body: Record<string, unknown>) {
    return { data: await this.delivery.createProject(context.organizationId, context.userId, body, context.modules) };
  }

  @Get('projects/:id')
  @RequirePermission(PERMISSIONS.DELIVERY_READ)
  @ApiOperation({ summary: 'Get a delivery project' })
  async get(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.delivery.getProject(context.organizationId, id, context.modules) };
  }

  @Patch('projects/:id')
  @RequirePermission(PERMISSIONS.DELIVERY_WRITE)
  @ApiOperation({ summary: 'Update a delivery project' })
  async update(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return { data: await this.delivery.updateProject(context.organizationId, context.userId, id, body, context.modules) };
  }

  @Post('projects/:id/members')
  @RequirePermission(PERMISSIONS.DELIVERY_WRITE)
  @ApiOperation({ summary: 'Add a manual project member' })
  async addMember(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return { data: await this.delivery.addMember(context.organizationId, context.userId, id, body, context.modules) };
  }

  @Delete('projects/:id/members/:memberId')
  @RequirePermission(PERMISSIONS.DELIVERY_WRITE)
  @ApiOperation({ summary: 'Remove a manual project member' })
  async removeMember(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Param('memberId') memberId: string,
  ) {
    return { data: await this.delivery.removeMember(context.organizationId, id, memberId, context.modules) };
  }

  @Post('projects/:id/tasks')
  @RequirePermission(PERMISSIONS.DELIVERY_WRITE)
  @ApiOperation({ summary: 'Add a task to a delivery project' })
  async addTask(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: { name?: unknown; billable?: unknown; billRate?: unknown; payRate?: unknown },
  ) {
    return { data: await this.delivery.addTask(context.organizationId, id, body, context.modules) };
  }

  @Patch('projects/:id/tasks/:taskId')
  @RequirePermission(PERMISSIONS.DELIVERY_WRITE)
  @ApiOperation({ summary: 'Update a task on a delivery project' })
  async updateTask(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Param('taskId') taskId: string,
    @Body() body: { name?: unknown; billable?: unknown; billRate?: unknown; payRate?: unknown },
  ) {
    return { data: await this.delivery.updateTask(context.organizationId, id, taskId, body, context.modules) };
  }

  @Delete('projects/:id/tasks/:taskId')
  @RequirePermission(PERMISSIONS.DELIVERY_WRITE)
  @ApiOperation({ summary: 'Remove a task from a delivery project' })
  async removeTask(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Param('taskId') taskId: string,
  ) {
    return { data: await this.delivery.removeTask(context.organizationId, id, taskId, context.modules) };
  }

  @Post('projects/:id/milestones')
  @RequirePermission(PERMISSIONS.DELIVERY_WRITE)
  @RequireFeature(FEATURE_KEYS.DELIVERY_MILESTONES)
  @ApiOperation({ summary: 'Add a milestone' })
  async addMilestone(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.delivery.addMilestone(
        context.organizationId,
        context.userId,
        id,
        body,
        context.modules,
        context.features,
      ),
    };
  }

  @Patch('projects/:id/milestones/:milestoneId')
  @RequirePermission(PERMISSIONS.DELIVERY_WRITE)
  @RequireFeature(FEATURE_KEYS.DELIVERY_MILESTONES)
  @ApiOperation({ summary: 'Update a milestone' })
  async updateMilestone(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Param('milestoneId') milestoneId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.delivery.updateMilestone(
        context.organizationId,
        context.userId,
        id,
        milestoneId,
        body,
        context.modules,
        context.features,
      ),
    };
  }

  @Post('projects/:id/health')
  @RequirePermission(PERMISSIONS.DELIVERY_WRITE)
  @RequireFeature(FEATURE_KEYS.DELIVERY_HEALTH)
  @ApiOperation({ summary: 'Capture a project health snapshot' })
  async health(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.delivery.captureHealth(
        context.organizationId,
        context.userId,
        id,
        body,
        context.modules,
        context.features,
      ),
    };
  }
}
