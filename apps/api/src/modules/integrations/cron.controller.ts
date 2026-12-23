import { Controller, Get, Headers, Inject, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { loadEnv } from '@qrew/config';
import { unauthenticated } from '../../common/app.exception.js';
import { isServerlessInvocation } from '../../common/invocation-deadline.js';
import { NoStore } from '../../common/http-cache.js';
import { isCronAuthorized } from './humand-client.js';
import { IntegrationsService } from './integrations.service.js';
import { waitUntilOrVoid } from './sync-continuation.js';

@ApiTags('cron')
@Controller('cron')
export class CronController {
  constructor(@Inject(IntegrationsService) private readonly integrations: IntegrationsService) {}

  @Get('humand-sync')
  @Post('humand-sync')
  @NoStore()
  @ApiOperation({ summary: 'Daily Humand employee + approved time-off sync. Authorized with CRON_SECRET.' })
  async humandSync(
    @Headers('authorization') authorization?: string,
    @Headers('x-vercel-cron') vercelCron?: string,
  ) {
    this.assertCron(authorization, vercelCron);
    if (isServerlessInvocation()) {
      await waitUntilOrVoid(() => this.integrations.syncAllHumandTenants());
      return { data: { started: true } };
    }
    return { data: await this.integrations.syncAllHumandTenants() };
  }

  @Get('target-recruit-sync')
  @Post('target-recruit-sync')
  @NoStore()
  @ApiOperation({ summary: 'TargetRecruit jobs + candidates sync. Authorized with CRON_SECRET.' })
  async targetRecruitSync(
    @Headers('authorization') authorization?: string,
    @Headers('x-vercel-cron') vercelCron?: string,
  ) {
    this.assertCron(authorization, vercelCron);
    if (isServerlessInvocation()) {
      await waitUntilOrVoid(() => this.integrations.syncAllTargetRecruitTenants());
      return { data: { started: true } };
    }
    return { data: await this.integrations.syncAllTargetRecruitTenants() };
  }

  private assertCron(authorization: string | undefined, vercelCron: string | undefined) {
    if (!isCronAuthorized(authorization, loadEnv().CRON_SECRET, { vercelCron })) {
      throw unauthenticated('Invalid cron secret.');
    }
  }
}
