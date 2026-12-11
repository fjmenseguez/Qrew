import { describe, expect, it } from 'vitest';
import { QUEUE_HEALTH, WORKER_HEARTBEAT_KEY } from './index.js';

describe('shared constants', () => {
  it('keeps queue and heartbeat keys stable', () => {
    expect(QUEUE_HEALTH).toBe('health');
    expect(WORKER_HEARTBEAT_KEY).toBe('qrew:worker:heartbeat');
  });
});
