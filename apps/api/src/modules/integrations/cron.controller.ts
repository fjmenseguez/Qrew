import { Controller, Get, Headers, Inject, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { loadEnv } from '@qrew/config';
import { unauthenticated } from '../../common/app.exception.js';
import { NoStore } from '../../common/http-cache.js';
import { isCronAuthorized } from './humand-client.js';
import { IntegrationsService } from './integrations.service.js';

@ApiTags('cron')
@Controller('cron')
export class CronController {
  constructor(@Inject(IntegrationsService) private readonly integrations: IntegrationsService) {}

  @Get('humand-sync')
  @Post('humand-sync')
  @NoStore()
  @ApiOperation({ summary: 'Daily Humand employee + approved time-off sync. Authorized with CRON_SECRET.' })
  async humandSync(@Headers('authorization') authorization?: string) {
    if (!isCronAuthorized(authorization, loadEnv().CRON_SECRET)) {
      throw unauthenticated('Invalid cron secret.');
    }
    return { data: await this.integrations.syncAllHumandTenants() };
  }

  @Get('target-recruit-sync')
  @Post('target-recruit-sync')
  @NoStore()
  @ApiOperation({ summary: 'TargetRecruit jobs + candidates sync. Authorized with CRON_SECRET.' })
  async targetRecruitSync(@Headers('authorization') authorization?: string) {
    if (!isCronAuthorized(authorization, loadEnv().CRON_SECRET)) {
      throw unauthenticated('Invalid cron secret.');
    }
    return { data: await this.integrations.syncAllTargetRecruitTenants() };
  }
}
