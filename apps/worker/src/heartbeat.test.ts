import { describe, expect, it, vi } from 'vitest';
import { WORKER_HEARTBEAT_KEY } from '@qrew/types';
import { writeHeartbeat } from './heartbeat.js';

describe('writeHeartbeat', () => {
  it('writes a short-lived tenant-agnostic ops key', async () => {
    const redis = { set: vi.fn().mockResolvedValue('OK') };
    await writeHeartbeat(redis as never, 123);
    expect(redis.set).toHaveBeenCalledWith(WORKER_HEARTBEAT_KEY, '123', 'EX', 30);
  });
});
