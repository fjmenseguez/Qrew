import { Body, Controller, Delete, Get, Inject, Put, Post, UseGuards } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { StorageConfigInput } from '@qrew/types';
import { PERMISSIONS } from '@qrew/types';
import { AuthGuard } from '../../common/auth.guard.js';
import { CurrentContext } from '../../common/current-context.js';
import { PermissionGuard, RequirePermission } from '../../common/permission.guard.js';
import type { RequestContext } from '../../common/request-context.js';
import { ApiSessionAuth } from '../../common/swagger.js';
import { StorageService } from './storage.service.js';

@ApiTags('storage')
@ApiSessionAuth()
@Controller('storage')
@UseGuards(AuthGuard, PermissionGuard)
export class StorageController {
  constructor(@Inject(StorageService) private readonly storage: StorageService) {}

  @Get('config')
  @RequirePermission(PERMISSIONS.SETTINGS_READ)
  @ApiOperation({ summary: 'Get the file storage configuration. Credentials are never returned.' })
  async getConfig(@CurrentContext() context: RequestContext) {
    return { data: await this.storage.getConfig(context.organizationId) };
  }

  @Put('config')
  @RequirePermission(PERMISSIONS.SETTINGS_STORAGE_MANAGE)
  @ApiOperation({
    summary: 'Create or update file storage. Omit credentials to keep the stored ones (same provider only).',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['provider', 'settings'],
      properties: {
        provider: { type: 'string', enum: ['S3', 'AZURE_BLOB', 'GOOGLE_DRIVE'] },
        settings: {
          type: 'object',
          description:
            'S3: bucket, region, endpoint?, prefix?. AZURE_BLOB: accountName, containerName, prefix?. GOOGLE_DRIVE: folderId.',
        },
        credentials: {
          type: 'object',
          description:
            'S3: accessKeyId, secretAccessKey. AZURE_BLOB: accountKey. GOOGLE_DRIVE: serviceAccountJson (key file contents).',
        },
      },
    },
  })
  async saveConfig(@CurrentContext() context: RequestContext, @Body() body: Partial<StorageConfigInput>) {
    return {
      data: await this.storage.saveConfig(context.organizationId, context.userId, {
        provider: body.provider as StorageConfigInput['provider'],
        settings: body.settings ?? {},
        credentials: body.credentials,
      }),
    };
  }

  @Delete('config')
  @RequirePermission(PERMISSIONS.SETTINGS_STORAGE_MANAGE)
  @ApiOperation({ summary: 'Remove file storage. Refused while files are stored in it.' })
  async removeConfig(@CurrentContext() context: RequestContext) {
    await this.storage.removeConfig(context.organizationId, context.userId);
    return { data: { removed: true } };
  }

  @Post('config/test')
  @RequirePermission(PERMISSIONS.SETTINGS_STORAGE_MANAGE)
  @ApiOperation({ summary: 'Test the configured storage by writing, reading, and deleting a test object.' })
  async testConfig(@CurrentContext() context: RequestContext) {
    return { data: await this.storage.testConfig(context.organizationId, context.userId) };
  }
}
