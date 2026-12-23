import { loadEnv } from '@qrew/config';
import { isServerlessInvocation } from '../../common/invocation-deadline.js';

const LOCK_MS = 70_000;

export function syncLockHeld(settings: Record<string, string>, key: string, now = Date.now()): boolean {
  const until = Date.parse(settings[key] ?? '');
  return Number.isFinite(until) && until > now;
}

export function nextSyncLockUntil(now = Date.now()): string {
  return new Date(now + LOCK_MS).toISOString();
}

export function publicApiOrigin(): string {
  const origin = loadEnv().WEB_ORIGIN.replace(/\/$/, '');
  if (origin.startsWith('http://') || origin.startsWith('https://')) {
    return origin;
  }
  const host = process.env.VERCEL_URL?.trim();
  return host ? `https://${host}` : '';
}

export async function waitUntilOrVoid(work: () => Promise<unknown>): Promise<boolean> {
  const run = () =>
    work().catch((error) => {
      console.error('[sync] background failed', error instanceof Error ? error.message : error);
    });
  try {
    const mod = await import('@vercel/functions');
    if (typeof mod.waitUntil === 'function') {
      mod.waitUntil(run());
      return true;
    }
  } catch {
    // Local Node has no waitUntil; fall through.
  }
  if (isServerlessInvocation()) {
    void run();
    return false;
  }
  void run();
  return false;
}

/** Register a follow-up cron invoke without awaiting it (avoids deadlocking the same isolate). */
export async function kickCronPath(path: `/api/v1/cron/${string}`): Promise<boolean> {
  const secret = loadEnv().CRON_SECRET.trim();
  const base = publicApiOrigin();
  if (!base.startsWith('http')) {
    return false;
  }
  const headers: Record<string, string> = {
    accept: 'application/json',
    'x-vercel-cron': '1',
  };
  if (secret) {
    headers.Authorization = `Bearer ${secret}`;
  }
  const url = `${base}${path}`;
  return waitUntilOrVoid(() => fetch(url, { method: 'POST', headers, keepalive: true }).then(() => undefined));
}

/** Keep the import on waitUntil of this request so the job actually starts. */
export async function continueJobAfterEnqueue(
  _cronPath: `/api/v1/cron/${string}`,
  work: () => Promise<unknown>,
): Promise<void> {
  await waitUntilOrVoid(work);
}
