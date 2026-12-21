import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { loadEnv } from '@qrew/config';
import { limitDatabasePoolUrl } from '@qrew/database';
import { PrismaClient } from './prisma-client.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({
      datasources: {
        db: { url: limitDatabasePoolUrl(loadEnv().DATABASE_URL) },
      },
    });
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
