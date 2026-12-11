import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HealthService } from './health.service.js';

@ApiTags('health')
@Controller()
export class HealthController {
  constructor(@Inject(HealthService) private readonly health: HealthService) {}

  @Get('health')
  @ApiOperation({ summary: 'Liveness and dependency snapshot' })
  @ApiOkResponse({ description: 'API process is up. Payload may be degraded.' })
  async live() {
    return { data: await this.health.getHealth() };
  }

  @Get('health/ready')
  @ApiOperation({ summary: 'Readiness: Postgres, Redis and worker heartbeat' })
  async ready() {
    const data = await this.health.getHealth();
    return { data };
  }
}
