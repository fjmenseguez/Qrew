import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@qrew/types';
import { AuthGuard } from '../../common/auth.guard.js';
import { CurrentContext } from '../../common/current-context.js';
import type { RequestContext } from '../../common/request-context.js';
import { PermissionGuard, RequirePermission } from '../../common/permission.guard.js';
import { notFound, validationError } from '../../common/app.exception.js';
import { AuthService } from '../identity/auth.service.js';
import { MembershipService } from './membership.service.js';
import { OrganizationService } from './organization.service.js';
import { EntitlementService } from '../entitlements/entitlement.service.js';
import { AuditService } from '../audit/audit.service.js';
import { ApiKeyService } from '../identity/api-key.service.js';
import { ApiSessionAuth } from '../../common/swagger.js';

@ApiTags('organization')
@ApiSessionAuth()
@Controller('organization')
@UseGuards(AuthGuard, PermissionGuard)
export class OrganizationController {
  constructor(
    @Inject(OrganizationService) private readonly organizations: OrganizationService,
    @Inject(MembershipService) private readonly memberships: MembershipService,
    @Inject(EntitlementService) private readonly entitlements: EntitlementService,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(ApiKeyService) private readonly apiKeys: ApiKeyService,
  ) {}

  @Get()
  async current(@CurrentContext() context: RequestContext) {
    return { data: await this.organizations.get(context.organizationId) };
  }

  @Patch()
  @RequirePermission(PERMISSIONS.SETTINGS_UPDATE)
  async update(
    @CurrentContext() context: RequestContext,
    @Body() body: { name?: string; timezone?: string; locale?: string; currency?: string },
  ) {
    return {
      data: await this.organizations.update(context.organizationId, context.userId, body),
    };
  }

  @Get('members')
  @RequirePermission(PERMISSIONS.MEMBERSHIP_READ)
  async members(
    @CurrentContext() context: RequestContext,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.memberships.list(context.organizationId, { q, status, page, pageSize });
  }

  @Get('members/:id')
  @RequirePermission(PERMISSIONS.MEMBERSHIP_READ)
  async member(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    const membership = await this.memberships.findById(context.organizationId, id);
    if (!membership) {
      throw notFound();
    }
    return { data: membership };
  }

  @Patch('members/:id')
  @RequirePermission(PERMISSIONS.MEMBERSHIP_UPDATE)
  async updateMember(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: { status?: 'ACTIVE' | 'DISABLED'; roleKey?: string; roleKeys?: string[] },
  ) {
    const roleKeys =
      body.roleKeys?.length
        ? body.roleKeys
        : body.roleKey?.trim()
          ? [body.roleKey.trim()]
          : null;
    if (!body.status && !roleKeys) {
      throw validationError('status, roleKey, or roleKeys is required.');
    }
    if (roleKeys) {
      const roleUpdated = await this.memberships.setRoles(
        context.organizationId,
        context.userId,
        id,
        roleKeys,
      );
      if (!roleUpdated) {
        throw notFound();
      }
    }
    if (body.status) {
      const updated = await this.memberships.setStatus(
        context.organizationId,
        context.userId,
        id,
        body.status,
      );
      if (!updated) {
        throw notFound();
      }
    }
    const members = await this.memberships.list(context.organizationId, { pageSize: '100' });
    const current = members.data.find((m) => m.id === id);
    return { data: current ?? { id } };
  }

  @Delete('members/:id')
  @RequirePermission(PERMISSIONS.MEMBERSHIP_UPDATE)
  async removeMember(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    const result = await this.memberships.remove(context.organizationId, context.userId, id);
    if (!result) {
      throw notFound();
    }
    return { data: result };
  }

  @Post('invitations')
  @RequirePermission(PERMISSIONS.MEMBERSHIP_INVITE)
  async invite(
    @CurrentContext() context: RequestContext,
    @Body() body: { email?: string; roleKey?: string },
  ) {
    if (!body.email) {
      throw validationError('email is required.');
    }
    const invitation = await this.auth.invite(
      context.organizationId,
      context.userId,
      body.email,
      body.roleKey ?? 'recruiter',
    );
    return { data: invitation };
  }

  @Get('modules')
  @RequirePermission(PERMISSIONS.SETTINGS_READ)
  async modules(@CurrentContext() context: RequestContext) {
    return { data: await this.entitlements.listModules(context.organizationId) };
  }

  @Patch('modules/:key')
  @RequirePermission(PERMISSIONS.SETTINGS_MODULES_MANAGE)
  async setModule(
    @CurrentContext() context: RequestContext,
    @Param('key') key: string,
    @Body() body: { enabled?: boolean },
  ) {
    if (typeof body.enabled !== 'boolean') {
      throw validationError('enabled must be a boolean.');
    }
    return {
      data: await this.entitlements.setModule(
        context.organizationId,
        context.userId,
        key,
        body.enabled,
      ),
    };
  }

  @Get('features')
  @RequirePermission(PERMISSIONS.SETTINGS_READ)
  async features(@CurrentContext() context: RequestContext) {
    return { data: await this.entitlements.listFeatures(context.organizationId) };
  }

  @Patch('features/:key')
  @RequirePermission(PERMISSIONS.SETTINGS_MODULES_MANAGE)
  async setFeature(
    @CurrentContext() context: RequestContext,
    @Param('key') key: string,
    @Body() body: { enabled?: boolean },
  ) {
    if (typeof body.enabled !== 'boolean') {
      throw validationError('enabled must be a boolean.');
    }
    return {
      data: await this.entitlements.setFeature(
        context.organizationId,
        context.userId,
        key,
        body.enabled,
      ),
    };
  }

  @Get('api-keys')
  @RequirePermission(PERMISSIONS.SETTINGS_API_KEYS)
  @ApiOperation({ summary: 'List organization API keys (secret is never returned)' })
  async apiKeysList(@CurrentContext() context: RequestContext) {
    return { data: await this.apiKeys.list(context.organizationId) };
  }

  @Post('api-keys')
  @RequirePermission(PERMISSIONS.SETTINGS_API_KEYS)
  @ApiOperation({ summary: 'Create an API key. The token is shown only once.' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string', example: 'CI integration' },
        roleKey: { type: 'string', example: 'recruiter', description: 'admin, recruiter, sales, or manager' },
        expiresAt: { type: 'string', format: 'date-time' },
      },
    },
  })
  async createApiKey(
    @CurrentContext() context: RequestContext,
    @Body() body: { name?: string; roleKey?: string; expiresAt?: string },
  ) {
    return { data: await this.apiKeys.create(context.organizationId, context.userId, body) };
  }

  @Delete('api-keys/:id')
  @RequirePermission(PERMISSIONS.SETTINGS_API_KEYS)
  @ApiOperation({ summary: 'Revoke an API key' })
  async revokeApiKey(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    return { data: await this.apiKeys.revoke(context.organizationId, context.userId, id) };
  }

  @Get('audit')
  @RequirePermission(PERMISSIONS.AUDIT_READ)
  async auditLog(@CurrentContext() context: RequestContext) {
    const rows = await this.audit.list(context.organizationId);
    return {
      data: rows.map((row) => ({
        id: row.id,
        action: row.action,
        resourceType: row.resourceType,
        resourceId: row.resourceId,
        createdAt: row.createdAt.toISOString(),
        actorUserId: row.actorUserId,
      })),
    };
  }
}
