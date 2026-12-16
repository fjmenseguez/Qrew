import { CanActivate, ExecutionContext, Inject, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { rateLimited } from './app.exception.js';
import { RedisService } from '../infrastructure/redis.service.js';

export interface RateLimitOptions {
  limit: number;
  windowSeconds: number;
  keyPrefix: string;
}

export const RATE_LIMIT_META = 'qrew:rate_limit';

export const RateLimit = (options: RateLimitOptions) => SetMetadata(RATE_LIMIT_META, options);

interface MemoryBucket {
  count: number;
  expiresAt: number;
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly fallback = new Map<string, MemoryBucket>();

  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const options = this.reflector.getAllAndOverride<RateLimitOptions | undefined>(RATE_LIMIT_META, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!options) {
      return true;
    }

    const req = context.switchToHttp().getRequest<Request>();
    const ip =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
        : undefined) ??
      req.ip ??
      'unknown';

    const key = `qrew:rl:${options.keyPrefix}:${ip}`;
    const count = await this.redis.incrementWindow(key, options.windowSeconds);
    const current = count ?? this.incrementMemory(key, options.windowSeconds);

    if (current > options.limit) {
      throw rateLimited();
    }
    return true;
  }

  private incrementMemory(key: string, windowSeconds: number): number {
    const now = Date.now();
    const existing = this.fallback.get(key);
    if (!existing || existing.expiresAt <= now) {
      const bucket = { count: 1, expiresAt: now + windowSeconds * 1000 };
      this.fallback.set(key, bucket);
      return 1;
    }
    existing.count += 1;
    return existing.count;
  }
}
