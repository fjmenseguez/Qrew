import { WORKER_HEARTBEAT_KEY } from '@qrew/types';
import { Redis } from 'ioredis';

export async function writeHeartbeat(redis: Redis, at = Date.now()) {
  await redis.set(WORKER_HEARTBEAT_KEY, String(at), 'EX', 30);
}
