import { Body, Controller, Get, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { FEATURE_KEYS, MODULE_KEYS, PERMISSIONS } from '@qrew/types';
import { AuthGuard } from '../../common/auth.guard.js';
import { CurrentContext } from '../../common/current-context.js';
import { FeatureGuard, RequireFeature } from '../../common/feature.guard.js';
import { ModuleGuard, RequireModule } from '../../common/module.guard.js';
import { PermissionGuard, RequirePermission } from '../../common/permission.guard.js';
import type { RequestContext } from '../../common/request-context.js';
import { ApiSessionAuth } from '../../common/swagger.js';
import { AnalyticsService } from './analytics.service.js';

@ApiTags('analytics')
@ApiSessionAuth()
@Controller('analytics')
@UseGuards(AuthGuard, ModuleGuard, PermissionGuard, FeatureGuard)
@RequireModule(MODULE_KEYS.ANALYTICS)
export class AnalyticsController {
  constructor(@Inject(AnalyticsService) private readonly analytics: AnalyticsService) {}

  @Get('snapshot')
  @RequirePermission(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Available dashboards and report counts' })
  async snapshot(@CurrentContext() context: RequestContext) {
    return { data: await this.analytics.snapshot(context.organizationId, context.modules) };
  }

  @Get('definitions')
  @RequirePermission(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Stable metric definitions' })
  async definitions() {
    return { data: await this.analytics.definitions() };
  }

  @Get('reports')
  @RequirePermission(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'List saved reports' })
  async listReports(@CurrentContext() context: RequestContext) {
    return { data: await this.analytics.listReports(context.organizationId) };
  }

  @Post('reports')
  @RequirePermission(PERMISSIONS.ANALYTICS_REPORTS_WRITE)
  @RequireFeature(FEATURE_KEYS.ANALYTICS_SAVED_REPORTS)
  @ApiOperation({ summary: 'Save a dashboard report configuration' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name', 'source'],
      properties: {
        name: { type: 'string', example: 'Weekly recruiting' },
        source: { type: 'string', example: 'recruiting' },
        filters: { type: 'object' },
      },
    },
  })
  async createReport(@CurrentContext() context: RequestContext, @Body() body: Record<string, unknown>) {
    return {
      data: await this.analytics.createReport(
        context.organizationId,
        context.userId,
        context.modules,
        context.features,
        body,
      ),
    };
  }

  @Get('reports/:id')
  @RequirePermission(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Get a saved report' })
  async getReport(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.analytics.getReport(context.organizationId, id) };
  }

  @Get('exports')
  @RequirePermission(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'List export jobs' })
  async listExports(@CurrentContext() context: RequestContext) {
    return { data: await this.analytics.listExports(context.organizationId) };
  }

  @Post('exports')
  @RequirePermission(PERMISSIONS.ANALYTICS_EXPORT)
  @RequireFeature(FEATURE_KEYS.ANALYTICS_EXPORT)
  @ApiOperation({ summary: 'Export a dashboard as CSV' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['source'],
      properties: {
        source: { type: 'string', example: 'recruiting' },
      },
    },
  })
  async createExport(@CurrentContext() context: RequestContext, @Body() body: Record<string, unknown>) {
    return {
      data: await this.analytics.createExport(
        context.organizationId,
        context.userId,
        context.modules,
        context.features,
        context.permissions,
        body,
      ),
    };
  }

  @Get('exports/:id')
  @RequirePermission(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Get an export job' })
  async getExport(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.analytics.getExport(context.organizationId, id) };
  }

  @Get('exports/:id/download')
  @RequirePermission(PERMISSIONS.ANALYTICS_EXPORT)
  @ApiOperation({ summary: 'Download completed export CSV' })
  async download(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.analytics.downloadExport(context.organizationId, id) };
  }

  @Get('recruiting')
  @RequirePermission(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Recruiting operational dashboard' })
  async recruiting(@CurrentContext() context: RequestContext) {
    return { data: await this.dashboard(context, 'recruiting') };
  }

  @Get('crm')
  @RequirePermission(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'CRM operational dashboard' })
  async crm(@CurrentContext() context: RequestContext) {
    return { data: await this.dashboard(context, 'crm') };
  }

  @Get('talent')
  @RequirePermission(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Talent operational dashboard' })
  async talent(@CurrentContext() context: RequestContext) {
    return { data: await this.dashboard(context, 'talent') };
  }

  @Get('staffing')
  @RequirePermission(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Staffing operational dashboard' })
  async staffing(@CurrentContext() context: RequestContext) {
    return { data: await this.dashboard(context, 'staffing') };
  }

  @Get('delivery')
  @RequirePermission(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Delivery operational dashboard' })
  async delivery(@CurrentContext() context: RequestContext) {
    return { data: await this.dashboard(context, 'delivery') };
  }

  @Get('finance')
  @RequirePermission(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Finance operational dashboard' })
  async finance(@CurrentContext() context: RequestContext) {
    return { data: await this.dashboard(context, 'finance') };
  }

  private dashboard(context: RequestContext, source: string) {
    return this.analytics.dashboard(
      context.organizationId,
      source,
      context.modules,
      context.features,
      context.permissions,
    );
  }
}
