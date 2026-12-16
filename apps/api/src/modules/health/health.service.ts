import { Inject, Injectable } from '@nestjs/common';
import { loadEnv } from '@qrew/config';
import type { HealthPayload, ServiceHealth } from '@qrew/types';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { RedisService } from '../../infrastructure/redis.service.js';

@Injectable()
export class HealthService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  async getHealth(): Promise<HealthPayload> {
    const [database, redisUp, worker] = await Promise.all([
      this.checkDatabase(),
      this.withTimeout(this.redis.ping(), 2_000, false),
      this.withTimeout(this.redis.hasWorkerHeartbeat(), 2_000, false),
    ]);

    const services = {
      api: 'up' as const,
      database,
      redis: redisUp ? ('up' as const) : ('down' as const),
      worker: worker ? ('up' as const) : ('down' as const),
    };

    const degraded = Object.values(services).some((status) => status !== 'up');

    return {
      status: degraded ? 'degraded' : 'ok',
      version: loadEnv().APP_VERSION,
      services,
    };
  }

  private async checkDatabase(): Promise<ServiceHealth> {
    try {
      await this.withTimeout(this.prisma.$queryRaw`SELECT 1`, 4_000, undefined);
      return 'up';
    } catch {
      return 'down';
    }
  }

  private withTimeout<T>(work: Promise<T>, ms: number, fallback: T): Promise<T> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (fallback !== undefined) {
          resolve(fallback);
        } else {
          reject(new Error(`timed out after ${ms}ms`));
        }
      }, ms);
      work.then(
        (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        (error: unknown) => {
          clearTimeout(timer);
          if (fallback !== undefined) {
            resolve(fallback);
          } else {
            reject(error);
          }
        },
      );
    });
  }
}
