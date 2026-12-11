import { Body, Controller, Delete, Get, Inject, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { FEATURE_KEYS, MODULE_KEYS, PERMISSIONS } from '@qrew/types';
import { AuthGuard } from '../../common/auth.guard.js';
import { CurrentContext } from '../../common/current-context.js';
import { FeatureGuard, RequireFeature } from '../../common/feature.guard.js';
import { ModuleGuard, RequireModule } from '../../common/module.guard.js';
import { PermissionGuard, RequirePermission } from '../../common/permission.guard.js';
import type { RequestContext } from '../../common/request-context.js';
import { ApiSessionAuth } from '../../common/swagger.js';
import { TimesheetService } from './timesheet.service.js';

@ApiTags('timesheets')
@ApiSessionAuth()
@Controller('timesheets')
@UseGuards(AuthGuard, ModuleGuard, PermissionGuard, FeatureGuard)
@RequireModule(MODULE_KEYS.TIMESHEETS)
export class TimesheetController {
  constructor(@Inject(TimesheetService) private readonly timesheets: TimesheetService) {}

  @Get('snapshot')
  @RequirePermission(PERMISSIONS.TIMESHEETS_READ)
  @ApiOperation({ summary: 'Timesheet workflow counts' })
  async snapshot(@CurrentContext() context: RequestContext) {
    return { data: await this.timesheets.snapshot(context.organizationId) };
  }

  @Get()
  @RequirePermission(PERMISSIONS.TIMESHEETS_READ)
  @ApiOperation({ summary: 'List timesheets' })
  list(
    @CurrentContext() context: RequestContext,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.timesheets.list(context.organizationId, { status, page, pageSize });
  }

  @Post()
  @RequirePermission(PERMISSIONS.TIMESHEETS_WRITE)
  @ApiOperation({ summary: 'Create a weekly timesheet' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['talentProfileId', 'periodStart'],
      properties: {
        talentProfileId: { type: 'string', format: 'uuid' },
        periodStart: { type: 'string', format: 'date' },
      },
    },
  })
  async create(@CurrentContext() context: RequestContext, @Body() body: Record<string, unknown>) {
    return { data: await this.timesheets.create(context.organizationId, context.userId, body, context.modules) };
  }

  @Get(':id')
  @RequirePermission(PERMISSIONS.TIMESHEETS_READ)
  @ApiOperation({ summary: 'Get a timesheet' })
  async get(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.timesheets.get(context.organizationId, id) };
  }

  @Post(':id/entries')
  @RequirePermission(PERMISSIONS.TIMESHEETS_WRITE)
  @ApiOperation({ summary: 'Add a timesheet entry' })
  async addEntry(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return { data: await this.timesheets.addEntry(context.organizationId, context.userId, id, body, context.modules) };
  }

  @Delete(':id/entries/:entryId')
  @RequirePermission(PERMISSIONS.TIMESHEETS_WRITE)
  @ApiOperation({ summary: 'Remove a timesheet entry' })
  async removeEntry(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Param('entryId') entryId: string,
  ) {
    return { data: await this.timesheets.removeEntry(context.organizationId, id, entryId) };
  }

  @Post(':id/submit')
  @RequirePermission(PERMISSIONS.TIMESHEETS_WRITE)
  @ApiOperation({ summary: 'Submit a timesheet for approval' })
  async submit(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.timesheets.submit(context.organizationId, context.userId, id) };
  }

  @Post(':id/approve')
  @RequirePermission(PERMISSIONS.TIMESHEETS_APPROVE)
  @RequireFeature(FEATURE_KEYS.TIMESHEETS_APPROVAL)
  @ApiOperation({ summary: 'Approve a submitted timesheet' })
  async approve(@CurrentContext() context: RequestContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    return { data: await this.timesheets.decide(context.organizationId, context.userId, id, 'APPROVED', body.note, context.features) };
  }

  @Post(':id/reject')
  @RequirePermission(PERMISSIONS.TIMESHEETS_APPROVE)
  @RequireFeature(FEATURE_KEYS.TIMESHEETS_APPROVAL)
  @ApiOperation({ summary: 'Reject a submitted timesheet' })
  async reject(@CurrentContext() context: RequestContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    return { data: await this.timesheets.decide(context.organizationId, context.userId, id, 'REJECTED', body.note, context.features) };
  }
}
