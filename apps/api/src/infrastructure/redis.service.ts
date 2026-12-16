import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { WORKER_HEARTBEAT_KEY } from '@qrew/types';
import { Redis } from 'ioredis';
import { redisOptionsOrNull } from './redis-options.js';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly client: Redis | null;

  constructor() {
    const options = redisOptionsOrNull();
    this.client = options ? new Redis(options) : null;
  }

  async ping(): Promise<boolean> {
    if (!this.client) return false;
    try {
      if (this.client.status === 'wait') {
        await this.client.connect();
      }
      return (await this.client.ping()) === 'PONG';
    } catch {
      return false;
    }
  }

  async hasWorkerHeartbeat(): Promise<boolean> {
    if (!this.client) return false;
    try {
      if (this.client.status === 'wait') {
        await this.client.connect();
      }
      const value = await this.client.get(WORKER_HEARTBEAT_KEY);
      return Boolean(value);
    } catch {
      return false;
    }
  }

  async incrementWindow(key: string, windowSeconds: number): Promise<number | null> {
    if (!this.client) return null;
    try {
      if (this.client.status === 'wait') {
        await this.client.connect();
      }
      const count = await this.client.incr(key);
      if (count === 1) {
        await this.client.expire(key, windowSeconds);
      }
      return count;
    } catch {
      return null;
    }
  }

  async onModuleDestroy() {
    this.client?.disconnect();
  }
}
