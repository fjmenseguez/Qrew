import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { loadEnv } from '@qrew/config';
import { PrismaClient } from './prisma-client.js';

function databaseUrlForServerless(url: string): string {
  try {
    const parsed = new URL(url);
    if (!parsed.searchParams.has('connect_timeout')) {
      parsed.searchParams.set('connect_timeout', '5');
    }
    if (!parsed.searchParams.has('pool_timeout')) {
      parsed.searchParams.set('pool_timeout', '5');
    }
    if (!parsed.searchParams.has('connection_limit')) {
      parsed.searchParams.set('connection_limit', '1');
    }
    if (!parsed.searchParams.has('pool_size')) {
      parsed.searchParams.set('pool_size', '1');
    }
    return parsed.href;
  } catch {
    return url;
  }
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({
      datasources: {
        db: { url: databaseUrlForServerless(loadEnv().DATABASE_URL) },
      },
    });
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
