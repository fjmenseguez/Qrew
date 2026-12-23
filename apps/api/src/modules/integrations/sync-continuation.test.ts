import { describe, expect, it, vi } from 'vitest';
import { continueJobAfterEnqueue, nextSyncLockUntil, syncLockHeld } from './sync-continuation.js';

describe('syncLockHeld', () => {
  it('treats a future lock as held and an expired lock as free', () => {
    const now = Date.parse('2026-12-22T18:00:00.000Z');
    expect(syncLockHeld({ humandSyncLockUntil: new Date(now + 10_000).toISOString() }, 'humandSyncLockUntil', now)).toBe(
      true,
    );
    expect(syncLockHeld({ humandSyncLockUntil: new Date(now - 10_000).toISOString() }, 'humandSyncLockUntil', now)).toBe(
      false,
    );
    expect(syncLockHeld({}, 'humandSyncLockUntil', now)).toBe(false);
  });

  it('issues a lock that outlives a 60s Vercel invoke', () => {
    const now = Date.parse('2026-12-22T18:00:00.000Z');
    const until = Date.parse(nextSyncLockUntil(now));
    expect(until - now).toBeGreaterThan(60_000);
  });
});

describe('continueJobAfterEnqueue', () => {
  it('runs the work in-process when not on Vercel', async () => {
    const work = vi.fn(async () => undefined);
    await continueJobAfterEnqueue('/api/v1/cron/tr-accounts', work, false);
    await vi.waitFor(() => expect(work).toHaveBeenCalledOnce());
  });
});
