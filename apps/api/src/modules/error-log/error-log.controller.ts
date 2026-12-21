import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@qrew/types';
import { AuthGuard } from '../../common/auth.guard.js';
import { CurrentContext } from '../../common/current-context.js';
import { PermissionGuard, RequirePermission } from '../../common/permission.guard.js';
import type { RequestContext } from '../../common/request-context.js';
import { ApiSessionAuth } from '../../common/swagger.js';
import { ErrorLogService } from './error-log.service.js';

@ApiTags('error-logs')
@ApiSessionAuth()
@Controller('error-logs')
@UseGuards(AuthGuard, PermissionGuard)
export class ErrorLogController {
  constructor(@Inject(ErrorLogService) private readonly errorLogs: ErrorLogService) {}

  @Get()
  @RequirePermission(PERMISSIONS.ERROR_LOGS_READ)
  @ApiOperation({ summary: 'List persisted application and migration errors. Admin only.' })
  async list(
    @CurrentContext() context: RequestContext,
    @Query('q') q?: string,
    @Query('section') section?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.errorLogs.list(context.organizationId, { q, section, page, pageSize });
  }
}
