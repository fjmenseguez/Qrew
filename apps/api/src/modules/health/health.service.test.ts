import { describe, expect, it, vi } from 'vitest';
import { HealthService } from './health.service.js';

describe('HealthService', () => {
  it('reports degraded when a dependency is down', async () => {
    const prisma = { $queryRaw: vi.fn().mockRejectedValue(new Error('db')) };
    const redis = {
      ping: vi.fn().mockResolvedValue(false),
      hasWorkerHeartbeat: vi.fn().mockResolvedValue(false),
    };

    const service = new HealthService(
      prisma as never,
      redis as never,
    );
    const result = await service.getHealth();

    expect(result.status).toBe('degraded');
    expect(result.services.api).toBe('up');
    expect(result.services.database).toBe('down');
    expect(result.services.redis).toBe('down');
    expect(result.services.worker).toBe('down');
  });

  it('reports ok when every dependency is up', async () => {
    const prisma = { $queryRaw: vi.fn().mockResolvedValue(1) };
    const redis = {
      ping: vi.fn().mockResolvedValue(true),
      hasWorkerHeartbeat: vi.fn().mockResolvedValue(true),
    };

    const service = new HealthService(prisma as never, redis as never);
    const result = await service.getHealth();

    expect(result.status).toBe('ok');
    expect(result.services).toEqual({
      api: 'up',
      database: 'up',
      redis: 'up',
      worker: 'up',
    });
  });
});
