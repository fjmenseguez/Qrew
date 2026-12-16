import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { loadEnv, redisConnection } from '@qrew/config';
import { WORKER_HEARTBEAT_KEY } from '@qrew/types';
import { Redis } from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly client: Redis;

  constructor() {
    const env = loadEnv();
    this.client = new Redis({
      ...redisConnection(env.REDIS_URL),
      maxRetriesPerRequest: 1,
      lazyConnect: true,
      enableOfflineQueue: false,
    });
  }

  async ping(): Promise<boolean> {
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
    this.client.disconnect();
  }
}
