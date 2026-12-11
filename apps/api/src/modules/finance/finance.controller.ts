import { Body, Controller, Get, Inject, Post, UseGuards } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { FEATURE_KEYS, MODULE_KEYS, PERMISSIONS } from '@qrew/types';
import { AuthGuard } from '../../common/auth.guard.js';
import { CurrentContext } from '../../common/current-context.js';
import { FeatureGuard, RequireFeature } from '../../common/feature.guard.js';
import { ModuleGuard, RequireModule } from '../../common/module.guard.js';
import { PermissionGuard, RequirePermission } from '../../common/permission.guard.js';
import type { RequestContext } from '../../common/request-context.js';
import { ApiSessionAuth } from '../../common/swagger.js';
import { FinanceService } from './finance.service.js';

@ApiTags('finance')
@ApiSessionAuth()
@Controller('finance')
@UseGuards(AuthGuard, ModuleGuard, PermissionGuard, FeatureGuard)
@RequireModule(MODULE_KEYS.FINANCE)
export class FinanceController {
  constructor(@Inject(FinanceService) private readonly finance: FinanceService) {}

  @Get('snapshot')
  @RequirePermission(PERMISSIONS.FINANCE_READ)
  @ApiOperation({ summary: 'Rate count and actuals when entitled' })
  async snapshot(@CurrentContext() context: RequestContext) {
    return { data: await this.finance.snapshot(context.organizationId, context.permissions, context.features) };
  }

  @Get('rates')
  @RequirePermission(PERMISSIONS.FINANCE_READ)
  @ApiOperation({ summary: 'List cost and billing rates' })
  async rates(@CurrentContext() context: RequestContext) {
    return { data: await this.finance.listRates(context.organizationId) };
  }

  @Post('rates')
  @RequirePermission(PERMISSIONS.FINANCE_WRITE)
  @ApiOperation({ summary: 'Create a cost or billing rate in integer cents' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['scopeType', 'scopeId', 'kind', 'amountCents', 'effectiveFrom'],
      properties: {
        scopeType: { type: 'string', example: 'TALENT' },
        scopeId: { type: 'string', format: 'uuid' },
        kind: { type: 'string', example: 'BILLING' },
        amountCents: { type: 'integer', example: 18500 },
        currency: { type: 'string', example: 'USD' },
        effectiveFrom: { type: 'string', format: 'date' },
        effectiveTo: { type: 'string', format: 'date' },
      },
    },
  })
  async createRate(@CurrentContext() context: RequestContext, @Body() body: Record<string, unknown>) {
    return { data: await this.finance.createRate(context.organizationId, context.userId, body) };
  }

  @Get('forecast')
  @RequirePermission(PERMISSIONS.FINANCE_READ)
  @RequireFeature(FEATURE_KEYS.FINANCE_FORECAST)
  @ApiOperation({ summary: 'Projected revenue, cost and margin from allocations' })
  async forecast(@CurrentContext() context: RequestContext) {
    return {
      data: await this.finance.forecast(context.organizationId, context.permissions, context.modules, context.features),
    };
  }

  @Get('actuals')
  @RequirePermission(PERMISSIONS.FINANCE_READ)
  @RequireFeature(FEATURE_KEYS.FINANCE_ACTUALS)
  @ApiOperation({ summary: 'Actuals from approved timesheets' })
  async actuals(@CurrentContext() context: RequestContext) {
    return { data: await this.finance.actualsView(context.organizationId, context.permissions, context.features) };
  }
}
