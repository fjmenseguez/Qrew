import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../common/auth.guard.js';
import { CurrentContext } from '../../common/current-context.js';
import type { RequestContext } from '../../common/request-context.js';
import { SearchService } from './search.service.js';

@ApiTags('Search')
@Controller('search')
@UseGuards(AuthGuard)
export class SearchController {
  constructor(@Inject(SearchService) private readonly searchService: SearchService) {}

  @Get()
  async search(
    @CurrentContext() ctx: RequestContext,
    @Query('q') q = '',
    @Query('limit') limit?: string,
  ) {
    const parsedLimit = limit ? Number(limit) : undefined;
    return { data: await this.searchService.search(ctx, q, parsedLimit) };
  }
}
