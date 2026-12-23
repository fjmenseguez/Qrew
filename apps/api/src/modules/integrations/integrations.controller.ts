import { Body, Controller, Get, Inject, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { IntegrationSaveInput } from '@qrew/types';
import { PERMISSIONS } from '@qrew/types';
import { validationError } from '../../common/app.exception.js';
import { NoStore } from '../../common/http-cache.js';
import { AuthGuard } from '../../common/auth.guard.js';
import { CurrentContext } from '../../common/current-context.js';
import { PermissionGuard, RequirePermission } from '../../common/permission.guard.js';
import type { RequestContext } from '../../common/request-context.js';
import { ApiSessionAuth } from '../../common/swagger.js';
import { IntegrationsService } from './integrations.service.js';

@ApiTags('integrations')
@ApiSessionAuth()
@Controller('integrations')
@UseGuards(AuthGuard, PermissionGuard)
export class IntegrationsController {
  constructor(@Inject(IntegrationsService) private readonly integrations: IntegrationsService) {}

  @Get()
  @RequirePermission(PERMISSIONS.SETTINGS_READ)
  @ApiOperation({ summary: 'List tenant integrations. Secrets are never returned.' })
  async list(@CurrentContext() context: RequestContext) {
    return { data: await this.integrations.list(context.organizationId) };
  }

  @Put()
  @RequirePermission(PERMISSIONS.SETTINGS_API_KEYS)
  @ApiOperation({ summary: 'Create or update a tenant integration. Omit a secret to keep the stored value.' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['provider'],
      properties: {
        provider: { type: 'string', enum: ['HUMAND', 'GOOGLE_SSO', 'DISTIBOT', 'TARGET_RECRUIT'] },
        enabled: { type: 'boolean' },
        settings: { type: 'object' },
        secrets: { type: 'object' },
      },
    },
  })
  async save(@CurrentContext() context: RequestContext, @Body() body: IntegrationSaveInput) {
    return {
      data: await this.integrations.save(context.organizationId, context.userId, body),
    };
  }

  @Post(':provider/test')
  @RequirePermission(PERMISSIONS.SETTINGS_API_KEYS)
  @ApiOperation({ summary: 'Test a saved tenant integration using stored credentials. Secrets are never returned.' })
  async test(@CurrentContext() context: RequestContext, @Param('provider') provider: string) {
    return { data: await this.integrations.test(context.organizationId, provider) };
  }

  @Post(':provider/sync')
  @RequirePermission(PERMISSIONS.SETTINGS_API_KEYS)
  @ApiOperation({ summary: 'Run Humand employee/time-off sync or TargetRecruit jobs/candidates sync.' })
  async sync(
    @CurrentContext() context: RequestContext,
    @Param('provider') provider: string,
    @Body() body: { search?: string; reset?: boolean; enqueue?: boolean; steps?: unknown },
  ) {
    if (provider === 'HUMAND') {
      const search = typeof body?.search === 'string' ? body.search.trim() : '';
      return {
        data: await this.integrations.syncHumand(context.organizationId, context.userId, {
          search: search || undefined,
          reset: body?.reset === true,
          enqueue: !search,
        }),
      };
    }
    if (provider === 'TARGET_RECRUIT') {
      return {
        data: await this.integrations.syncTargetRecruit(context.organizationId, context.userId, {
          reset: body?.reset === true,
          enqueue: body?.enqueue === true,
          steps: Array.isArray(body?.steps) ? body.steps.map((item) => String(item)) : undefined,
        }),
      };
    }
    throw validationError('Only Humand and TargetRecruit support sync.');
  }

  @Post(':provider/jobs/:job/start')
  @RequirePermission(PERMISSIONS.SETTINGS_API_KEYS)
  @ApiOperation({ summary: 'Queue one Humand or TargetRecruit job. Returns immediately.' })
  async startJob(
    @CurrentContext() context: RequestContext,
    @Param('provider') provider: string,
    @Param('job') job: string,
  ) {
    const key = provider === 'HUMAND' ? `humand.${job}` : `tr.${job}`;
    return { data: await this.integrations.startIntegrationJob(context.organizationId, context.userId, key) };
  }

  @Post(':provider/jobs/:job/stop')
  @RequirePermission(PERMISSIONS.SETTINGS_API_KEYS)
  @ApiOperation({ summary: 'Stop a running Humand or TargetRecruit job.' })
  async stopJob(
    @CurrentContext() context: RequestContext,
    @Param('provider') provider: string,
    @Param('job') job: string,
  ) {
    const key = provider === 'HUMAND' ? `humand.${job}` : `tr.${job}`;
    return { data: await this.integrations.stopIntegrationJob(context.organizationId, key) };
  }

  @Get(':provider/progress')
  @NoStore()
  @RequirePermission(PERMISSIONS.SETTINGS_API_KEYS)
  @ApiOperation({ summary: 'Live Humand or TargetRecruit sync progress.' })
  async progress(@CurrentContext() context: RequestContext, @Param('provider') provider: string) {
    if (provider === 'HUMAND') {
      return { data: await this.integrations.progressHumand(context.organizationId) };
    }
    if (provider === 'TARGET_RECRUIT') {
      return { data: await this.integrations.progressTargetRecruit(context.organizationId) };
    }
    throw validationError('Only Humand and TargetRecruit support progress.');
  }

  @Get(':provider/skip-report')
  @RequirePermission(PERMISSIONS.SETTINGS_API_KEYS)
  @ApiOperation({ summary: 'CSV of records that did not migrate in the current Humand or TargetRecruit cycle.' })
  async skipReport(@CurrentContext() context: RequestContext, @Param('provider') provider: string) {
    return { data: await this.integrations.downloadSkipReport(context.organizationId, provider) };
  }

  @Post(':provider/inspect')
  @RequirePermission(PERMISSIONS.SETTINGS_API_KEYS)
  @ApiOperation({
    summary: 'Probe TargetRecruit Salesforce REST: OAS, sObject list, describe, counts, and sample rows.',
  })
  async inspect(@CurrentContext() context: RequestContext, @Param('provider') provider: string) {
    if (provider !== 'TARGET_RECRUIT') {
      throw validationError('Only TargetRecruit supports inspect.');
    }
    return { data: await this.integrations.inspectTargetRecruit(context.organizationId) };
  }
}
