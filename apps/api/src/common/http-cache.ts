import { SetMetadata } from '@nestjs/common';
import { createHash } from 'node:crypto';

export const HTTP_CACHE_KEY = 'httpCache';

export type HttpCacheVisibility = 'public' | 'private' | 'no-store';

export type HttpCachePolicy = {
  visibility: HttpCacheVisibility;
  maxAge?: number;
  swr?: number;
  etag?: boolean;
};

export const HttpCache = (policy: HttpCachePolicy) => SetMetadata(HTTP_CACHE_KEY, policy);

export const NoStore = () => HttpCache({ visibility: 'no-store' });

export function defaultCachePolicy(method: string, path: string): HttpCachePolicy {
  const verb = method.toUpperCase();
  const pathname = path.split('?')[0] ?? path;

  if (verb !== 'GET' && verb !== 'HEAD') {
    return { visibility: 'no-store' };
  }

  if (
    pathname.includes('/auth/oauth') ||
    pathname.endsWith('/auth/me') ||
    pathname.endsWith('/auth/profile') ||
    pathname.includes('/auth/invitations') ||
    pathname.includes('/cron/') ||
    pathname.includes('/progress')
  ) {
    return { visibility: 'no-store' };
  }

  if (pathname.endsWith('/health') || pathname.includes('/health/')) {
    return { visibility: 'public', maxAge: 5, swr: 15, etag: true };
  }

  if (pathname.endsWith('/auth/providers')) {
    return { visibility: 'public', maxAge: 60, swr: 300, etag: true };
  }

  return { visibility: 'private', maxAge: 0, swr: 30, etag: true };
}

export function cacheControlValue(policy: HttpCachePolicy): string {
  if (policy.visibility === 'no-store') {
    return 'private, no-store';
  }
  const maxAge = policy.maxAge ?? 0;
  const swr = policy.swr ?? 0;
  const parts = [policy.visibility, `max-age=${maxAge}`];
  if (swr > 0) {
    parts.push(`stale-while-revalidate=${swr}`);
  }
  if (policy.visibility === 'public') {
    parts.push(`s-maxage=${maxAge}`);
  }
  return parts.join(', ');
}

export function applyHttpCacheHeaders(
  setHeader: (name: string, value: string) => void,
  policy: HttpCachePolicy,
): void {
  setHeader('Cache-Control', cacheControlValue(policy));
  if (policy.visibility === 'private' || policy.visibility === 'no-store') {
    setHeader('CDN-Cache-Control', 'no-store');
    setHeader('Vercel-CDN-Cache-Control', 'no-store');
    setHeader('Vary', 'Cookie, Authorization');
  }
}

export function weakEtag(body: unknown): string | null {
  if (body === undefined || body === null) {
    return null;
  }
  if (typeof body === 'object' && isStreamLike(body)) {
    return null;
  }
  try {
    const json = typeof body === 'string' ? body : JSON.stringify(body);
    const hash = createHash('sha1').update(json).digest('base64url');
    return `W/"${hash}"`;
  } catch {
    return null;
  }
}

export function etagMatches(ifNoneMatch: string | undefined, etag: string): boolean {
  if (!ifNoneMatch) {
    return false;
  }
  if (ifNoneMatch.trim() === '*') {
    return true;
  }
  return ifNoneMatch
    .split(',')
    .map((part) => part.trim())
    .includes(etag);
}

function isStreamLike(value: object): boolean {
  return (
    'getStream' in value ||
    (typeof (value as { pipe?: unknown }).pipe === 'function' &&
      typeof (value as { on?: unknown }).on === 'function')
  );
}
