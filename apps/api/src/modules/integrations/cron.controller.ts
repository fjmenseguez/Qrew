import { Controller, Get, Headers, Inject, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { loadEnv } from '@qrew/config';
import { unauthenticated } from '../../common/app.exception.js';
import { isServerlessInvocation } from '../../common/invocation-deadline.js';
import { NoStore } from '../../common/http-cache.js';
import { isCronAuthorized } from './humand-client.js';
import { IntegrationsService } from './integrations.service.js';
import { INTEGRATION_JOBS } from './integration-jobs.js';
import { waitUntilOrVoid } from './sync-continuation.js';

@ApiTags('cron')
@Controller('cron')
export class CronController {
  constructor(@Inject(IntegrationsService) private readonly integrations: IntegrationsService) {}

  @Get('integrations')
  @Post('integrations')
  @NoStore()
  @ApiOperation({ summary: 'Tick at most one running Humand or TargetRecruit job. Keeps Vercel concurrency free for the app.' })
  async tickIntegrations(
    @Headers('authorization') authorization?: string,
    @Headers('x-vercel-cron') vercelCron?: string,
  ) {
    this.assertCron(authorization, vercelCron);
    return this.runJobs(INTEGRATION_JOBS.map((job) => job.key));
  }

  @Get('humand-sync')
  @Post('humand-sync')
  @NoStore()
  @ApiOperation({ summary: 'Tick Humand employee + time-off jobs. Authorized with CRON_SECRET.' })
  async humandSync(
    @Headers('authorization') authorization?: string,
    @Headers('x-vercel-cron') vercelCron?: string,
  ) {
    this.assertCron(authorization, vercelCron);
    return this.runJobs(['humand.employees', 'humand.timeoff']);
  }

  @Get('target-recruit-sync')
  @Post('target-recruit-sync')
  @NoStore()
  @ApiOperation({ summary: 'Tick TargetRecruit jobs. Authorized with CRON_SECRET.' })
  async targetRecruitSync(
    @Headers('authorization') authorization?: string,
    @Headers('x-vercel-cron') vercelCron?: string,
  ) {
    this.assertCron(authorization, vercelCron);
    return this.runJobs(['tr.accounts', 'tr.jobs', 'tr.applicants', 'tr.allocations', 'tr.hours']);
  }

  @Get('humand-employees')
  @Post('humand-employees')
  @NoStore()
  async humandEmployees(
    @Headers('authorization') authorization?: string,
    @Headers('x-vercel-cron') vercelCron?: string,
  ) {
    this.assertCron(authorization, vercelCron);
    return this.runJobs(['humand.employees']);
  }

  @Get('humand-timeoff')
  @Post('humand-timeoff')
  @NoStore()
  async humandTimeOff(
    @Headers('authorization') authorization?: string,
    @Headers('x-vercel-cron') vercelCron?: string,
  ) {
    this.assertCron(authorization, vercelCron);
    return this.runJobs(['humand.timeoff']);
  }

  @Get('tr-accounts')
  @Post('tr-accounts')
  @NoStore()
  async trAccounts(
    @Headers('authorization') authorization?: string,
    @Headers('x-vercel-cron') vercelCron?: string,
  ) {
    this.assertCron(authorization, vercelCron);
    return this.runJobs(['tr.accounts']);
  }

  @Get('tr-jobs')
  @Post('tr-jobs')
  @NoStore()
  async trJobs(
    @Headers('authorization') authorization?: string,
    @Headers('x-vercel-cron') vercelCron?: string,
  ) {
    this.assertCron(authorization, vercelCron);
    return this.runJobs(['tr.jobs']);
  }

  @Get('tr-applicants')
  @Post('tr-applicants')
  @NoStore()
  async trApplicants(
    @Headers('authorization') authorization?: string,
    @Headers('x-vercel-cron') vercelCron?: string,
  ) {
    this.assertCron(authorization, vercelCron);
    return this.runJobs(['tr.applicants']);
  }

  @Get('tr-allocations')
  @Post('tr-allocations')
  @NoStore()
  async trAllocations(
    @Headers('authorization') authorization?: string,
    @Headers('x-vercel-cron') vercelCron?: string,
  ) {
    this.assertCron(authorization, vercelCron);
    return this.runJobs(['tr.allocations']);
  }

  @Get('tr-hours')
  @Post('tr-hours')
  @NoStore()
  async trHours(
    @Headers('authorization') authorization?: string,
    @Headers('x-vercel-cron') vercelCron?: string,
  ) {
    this.assertCron(authorization, vercelCron);
    return this.runJobs(['tr.hours']);
  }

  private async runJobs(keys: string[]) {
    const work = () => this.integrations.tickIntegrationJobs(keys);
    if (isServerlessInvocation()) {
      await waitUntilOrVoid(work);
      return { data: { started: true, jobs: keys } };
    }
    return { data: await work() };
  }

  private assertCron(authorization: string | undefined, vercelCron: string | undefined) {
    if (!isCronAuthorized(authorization, loadEnv().CRON_SECRET, { vercelCron })) {
      throw unauthenticated('Invalid cron secret.');
    }
  }
}
