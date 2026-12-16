import { loadEnv, redisConnection } from '@qrew/config';

/** ioredis / BullMQ connection. Null when Redis is not configured (Vercel API). */
export function redisOptionsOrNull() {
  const url = loadEnv().REDIS_URL.trim();
  if (!url) {
    return null;
  }
  return {
    ...redisConnection(url),
    maxRetriesPerRequest: 1,
    lazyConnect: true as const,
    enableOfflineQueue: false,
    connectTimeout: 1_500,
    commandTimeout: 1_500,
    retryStrategy: () => null,
  };
}
