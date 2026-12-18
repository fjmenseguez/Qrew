import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { MODULE_KEYS, PERMISSIONS } from '@qrew/types';
import { AuthGuard } from '../../common/auth.guard.js';
import { CurrentContext } from '../../common/current-context.js';
import { ModuleGuard, RequireModule } from '../../common/module.guard.js';
import { PermissionGuard, RequirePermission } from '../../common/permission.guard.js';
import type { RequestContext } from '../../common/request-context.js';
import { ApiSessionAuth } from '../../common/swagger.js';
import { CrmService } from './crm.service.js';

@ApiTags('crm')
@ApiSessionAuth()
@Controller('crm')
@UseGuards(AuthGuard, ModuleGuard, PermissionGuard)
@RequireModule(MODULE_KEYS.CRM)
export class CrmController {
  constructor(@Inject(CrmService) private readonly crm: CrmService) {}

  @Get('pipeline')
  @RequirePermission(PERMISSIONS.OPPORTUNITIES_READ)
  async pipeline(@CurrentContext() context: RequestContext) {
    return { data: await this.crm.listPipeline(context.organizationId) };
  }

  @Put('pipeline')
  @RequirePermission(PERMISSIONS.CRM_PIPELINE_MANAGE)
  async replacePipeline(
    @CurrentContext() context: RequestContext,
    @Body() body: { stages?: Array<{ key?: string; name?: string; rail?: string; outcome?: string }> },
  ) {
    return { data: await this.crm.replacePipeline(context.organizationId, context.userId, body.stages ?? []) };
  }

  @Get('forecast')
  @RequirePermission(PERMISSIONS.OPPORTUNITIES_READ)
  async forecast(@CurrentContext() context: RequestContext) {
    return { data: await this.crm.forecast(context.organizationId, context.permissions) };
  }

  @Get('accounts')
  @RequirePermission(PERMISSIONS.ACCOUNTS_READ)
  listAccounts(
    @CurrentContext() context: RequestContext,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.crm.listAccounts(context.organizationId, { q, status, page, pageSize });
  }

  @Post('accounts')
  @RequirePermission(PERMISSIONS.ACCOUNTS_WRITE)
  async createAccount(@CurrentContext() context: RequestContext, @Body() body: Record<string, unknown>) {
    return { data: await this.crm.createAccount(context.organizationId, context.userId, body) };
  }

  @Get('accounts/:id')
  @RequirePermission(PERMISSIONS.ACCOUNTS_READ)
  async getAccount(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.crm.getAccount(context.organizationId, id) };
  }

  @Get('accounts/:id/summary')
  @RequirePermission(PERMISSIONS.ACCOUNTS_READ)
  async getAccountSummary(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return {
      data: await this.crm.getAccountSummary(
        context.organizationId,
        id,
        context.modules,
        context.permissions,
      ),
    };
  }

  @Patch('accounts/:id')
  @RequirePermission(PERMISSIONS.ACCOUNTS_WRITE)
  async updateAccount(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return { data: await this.crm.updateAccount(context.organizationId, context.userId, id, body) };
  }

  @Delete('accounts/:id')
  @RequirePermission(PERMISSIONS.ACCOUNTS_WRITE)
  async archiveAccount(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.crm.archiveAccount(context.organizationId, context.userId, id) };
  }

  @Get('contacts')
  @RequirePermission(PERMISSIONS.CONTACTS_READ)
  listContacts(
    @CurrentContext() context: RequestContext,
    @Query('q') q?: string,
    @Query('accountId') accountId?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.crm.listContacts(context.organizationId, { q, accountId, page, pageSize });
  }

  @Post('contacts')
  @RequirePermission(PERMISSIONS.CONTACTS_WRITE)
  async createContact(@CurrentContext() context: RequestContext, @Body() body: Record<string, unknown>) {
    return { data: await this.crm.createContact(context.organizationId, context.userId, body) };
  }

  @Get('contacts/:id')
  @RequirePermission(PERMISSIONS.CONTACTS_READ)
  async getContact(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.crm.getContact(context.organizationId, id) };
  }

  @Patch('contacts/:id')
  @RequirePermission(PERMISSIONS.CONTACTS_WRITE)
  async updateContact(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return { data: await this.crm.updateContact(context.organizationId, context.userId, id, body) };
  }

  @Delete('contacts/:id')
  @RequirePermission(PERMISSIONS.CONTACTS_WRITE)
  async archiveContact(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.crm.archiveContact(context.organizationId, context.userId, id) };
  }

  @Get('leads')
  @RequirePermission(PERMISSIONS.LEADS_READ)
  listLeads(
    @CurrentContext() context: RequestContext,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.crm.listLeads(context.organizationId, { q, status, page, pageSize });
  }

  @Post('leads')
  @RequirePermission(PERMISSIONS.LEADS_WRITE)
  async createLead(@CurrentContext() context: RequestContext, @Body() body: Record<string, unknown>) {
    return { data: await this.crm.createLead(context.organizationId, context.userId, body) };
  }

  @Get('leads/:id')
  @RequirePermission(PERMISSIONS.LEADS_READ)
  async getLead(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.crm.getLead(context.organizationId, id) };
  }

  @Patch('leads/:id')
  @RequirePermission(PERMISSIONS.LEADS_WRITE)
  async updateLead(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return { data: await this.crm.updateLead(context.organizationId, context.userId, id, body) };
  }

  @Post('leads/:id/status')
  @RequirePermission(PERMISSIONS.LEADS_WRITE)
  async moveLead(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: { status?: string },
  ) {
    return { data: await this.crm.moveLead(context.organizationId, context.userId, id, body.status) };
  }

  @Post('leads/:id/convert')
  @RequirePermission(PERMISSIONS.LEADS_WRITE)
  async convertLead(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.crm.convertLead(
        context.organizationId,
        context.userId,
        id,
        body,
        context.permissions,
      ),
    };
  }

  @Get('opportunities')
  @RequirePermission(PERMISSIONS.OPPORTUNITIES_READ)
  async listOpportunities(
    @CurrentContext() context: RequestContext,
    @Query('q') q?: string,
    @Query('accountId') accountId?: string,
    @Query('stageKey') stageKey?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.crm.listOpportunities(context.organizationId, context.permissions, {
      q,
      accountId,
      stageKey,
      page,
      pageSize,
    });
  }

  @Post('opportunities')
  @RequirePermission(PERMISSIONS.OPPORTUNITIES_WRITE)
  async createOpportunity(@CurrentContext() context: RequestContext, @Body() body: Record<string, unknown>) {
    return {
      data: await this.crm.createOpportunity(
        context.organizationId,
        context.userId,
        context.permissions,
        body,
      ),
    };
  }

  @Get('opportunities/:id')
  @RequirePermission(PERMISSIONS.OPPORTUNITIES_READ)
  async getOpportunity(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.crm.getOpportunity(context.organizationId, id, context.permissions) };
  }

  @Patch('opportunities/:id')
  @RequirePermission(PERMISSIONS.OPPORTUNITIES_WRITE)
  async updateOpportunity(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return {
      data: await this.crm.updateOpportunity(
        context.organizationId,
        context.userId,
        id,
        context.permissions,
        body,
      ),
    };
  }

  @Patch('opportunities/:id/stage')
  @RequirePermission(PERMISSIONS.OPPORTUNITIES_WRITE)
  async moveOpportunity(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: { stageKey?: string; lossReason?: string },
  ) {
    return {
      data: await this.crm.moveOpportunity(
        context.organizationId,
        context.userId,
        id,
        context.permissions,
        body.stageKey,
        body.lossReason,
      ),
    };
  }

  @Get('activities')
  @RequirePermission(PERMISSIONS.ACCOUNTS_READ)
  async listActivities(
    @CurrentContext() context: RequestContext,
    @Query('subjectType') subjectType?: string,
    @Query('subjectId') subjectId?: string,
  ) {
    return { data: await this.crm.listActivities(context.organizationId, subjectType, subjectId) };
  }

  @Post('activities')
  @RequirePermission(PERMISSIONS.ACCOUNTS_WRITE)
  async createActivity(@CurrentContext() context: RequestContext, @Body() body: Record<string, unknown>) {
    return { data: await this.crm.createActivity(context.organizationId, context.userId, body) };
  }

  @Post('activities/:id/complete')
  @RequirePermission(PERMISSIONS.ACCOUNTS_WRITE)
  async completeActivity(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.crm.completeActivity(context.organizationId, id) };
  }
}
