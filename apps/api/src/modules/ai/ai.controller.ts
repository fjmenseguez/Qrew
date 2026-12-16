import { Controller, Get, Inject, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../common/auth.guard.js';
import { AiGatewayService } from './ai-gateway.service.js';

@ApiTags('AI')
@Controller('ai')
@UseGuards(AuthGuard)
export class AiController {
  constructor(@Inject(AiGatewayService) private readonly ai: AiGatewayService) {}

  @Get('status')
  status() {
    return { data: this.ai.status() };
  }
}
