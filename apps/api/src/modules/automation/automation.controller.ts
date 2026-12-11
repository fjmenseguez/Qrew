import { Body, Controller, Get, Inject, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { MODULE_KEYS, PERMISSIONS } from '@qrew/types';
import { AuthGuard } from '../../common/auth.guard.js';
import { CurrentContext } from '../../common/current-context.js';
import { ModuleGuard, RequireModule } from '../../common/module.guard.js';
import { PermissionGuard, RequirePermission } from '../../common/permission.guard.js';
import type { RequestContext } from '../../common/request-context.js';
import { ApiSessionAuth } from '../../common/swagger.js';
import { AutomationService } from './automation.service.js';

@ApiTags('automation')
@ApiSessionAuth()
@Controller('automation')
@UseGuards(AuthGuard, ModuleGuard, PermissionGuard)
@RequireModule(MODULE_KEYS.AUTOMATION)
export class AutomationController {
  constructor(@Inject(AutomationService) private readonly automation: AutomationService) {}

  @Get('snapshot')
  @RequirePermission(PERMISSIONS.AUTOMATION_READ)
  @ApiOperation({ summary: 'Workflow and execution counts' })
  async snapshot(@CurrentContext() context: RequestContext) {
    return { data: await this.automation.snapshot(context.organizationId) };
  }

  @Get('workflows')
  @RequirePermission(PERMISSIONS.AUTOMATION_READ)
  @ApiOperation({ summary: 'List automation workflows' })
  async list(@CurrentContext() context: RequestContext) {
    return { data: await this.automation.list(context.organizationId) };
  }

  @Post('workflows')
  @RequirePermission(PERMISSIONS.AUTOMATION_WRITE)
  @ApiOperation({ summary: 'Create a trigger/condition/action workflow' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name', 'triggerType', 'triggerEntity', 'actions'],
      properties: {
        name: { type: 'string', example: 'Notify on project created' },
        triggerType: { type: 'string', example: 'ENTITY_CREATED' },
        triggerEntity: { type: 'string', example: 'delivery_project' },
        conditions: { type: 'object' },
        actions: { type: 'array', items: { type: 'object' } },
      },
    },
  })
  async create(@CurrentContext() context: RequestContext, @Body() body: Record<string, unknown>) {
    return { data: await this.automation.create(context.organizationId, context.userId, body) };
  }

  @Get('workflows/:id')
  @RequirePermission(PERMISSIONS.AUTOMATION_READ)
  @ApiOperation({ summary: 'Get a workflow' })
  async get(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.automation.get(context.organizationId, id) };
  }

  @Patch('workflows/:id')
  @RequirePermission(PERMISSIONS.AUTOMATION_WRITE)
  @ApiOperation({ summary: 'Update a workflow and bump version' })
  async update(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return { data: await this.automation.update(context.organizationId, context.userId, id, body) };
  }

  @Post('workflows/:id/run')
  @RequirePermission(PERMISSIONS.AUTOMATION_WRITE)
  @ApiOperation({ summary: 'Manually invoke a MANUAL workflow' })
  async run(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.automation.runManual(context.organizationId, context.userId, id, context.features) };
  }

  @Get('executions')
  @RequirePermission(PERMISSIONS.AUTOMATION_READ)
  @ApiOperation({ summary: 'Recent workflow execution history' })
  async executions(@CurrentContext() context: RequestContext) {
    return { data: await this.automation.listExecutions(context.organizationId) };
  }
}
