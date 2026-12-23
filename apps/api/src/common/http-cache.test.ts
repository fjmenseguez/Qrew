import { describe, expect, it } from 'vitest';
import {
  applyHttpCacheHeaders,
  cacheControlValue,
  defaultCachePolicy,
  etagMatches,
  weakEtag,
} from './http-cache.js';

describe('defaultCachePolicy', () => {
  it('never CDN-caches mutations', () => {
    expect(defaultCachePolicy('PUT', '/api/v1/timesheets/abc/hours').visibility).toBe('no-store');
    expect(defaultCachePolicy('POST', '/api/v1/timesheets/abc/submit').visibility).toBe('no-store');
  });

  it('keeps session and cron off caches', () => {
    expect(defaultCachePolicy('GET', '/api/v1/auth/me').visibility).toBe('no-store');
    expect(defaultCachePolicy('GET', '/api/v1/cron/humand-sync').visibility).toBe('no-store');
    expect(defaultCachePolicy('GET', '/api/v1/cron/target-recruit-sync').visibility).toBe('no-store');
    expect(defaultCachePolicy('GET', '/api/v1/integrations/HUMAND/progress').visibility).toBe('no-store');
    expect(defaultCachePolicy('GET', '/api/v1/integrations/TARGET_RECRUIT/progress').visibility).toBe(
      'no-store',
    );
  });

  it('allows a short public cache on health and login providers', () => {
    expect(defaultCachePolicy('GET', '/api/v1/health')).toEqual({
      visibility: 'public',
      maxAge: 5,
      swr: 15,
      etag: true,
    });
    expect(defaultCachePolicy('GET', '/api/v1/auth/providers').visibility).toBe('public');
  });

  it('uses private browser SWR for timesheets and other authenticated GETs', () => {
    const sheet = defaultCachePolicy('GET', '/api/v1/timesheets/month-view?month=2026-12');
    expect(sheet).toEqual({ visibility: 'private', maxAge: 0, swr: 30, etag: true });
    expect(defaultCachePolicy('GET', '/api/v1/timesheets/hours-report').visibility).toBe('private');
    expect(defaultCachePolicy('GET', '/api/v1/talent/people').visibility).toBe('private');
  });
});

describe('cacheControlValue', () => {
  it('sets s-maxage only on public responses', () => {
    expect(cacheControlValue({ visibility: 'public', maxAge: 5, swr: 15 })).toBe(
      'public, max-age=5, stale-while-revalidate=15, s-maxage=5',
    );
    expect(cacheControlValue({ visibility: 'private', maxAge: 0, swr: 30 })).toBe(
      'private, max-age=0, stale-while-revalidate=30',
    );
    expect(cacheControlValue({ visibility: 'no-store' })).toBe('private, no-store');
  });
});

describe('applyHttpCacheHeaders', () => {
  it('blocks the shared CDN for private and no-store bodies', () => {
    const headers: Record<string, string> = {};
    applyHttpCacheHeaders((name, value) => {
      headers[name] = value;
    }, { visibility: 'private', maxAge: 0, swr: 30 });
    expect(headers['CDN-Cache-Control']).toBe('no-store');
    expect(headers['Vercel-CDN-Cache-Control']).toBe('no-store');
    expect(headers.Vary).toBe('Cookie, Authorization');
  });

  it('does not send CDN no-store on public health-style responses', () => {
    const headers: Record<string, string> = {};
    applyHttpCacheHeaders((name, value) => {
      headers[name] = value;
    }, { visibility: 'public', maxAge: 5, swr: 15 });
    expect(headers['CDN-Cache-Control']).toBeUndefined();
  });
});

describe('etag', () => {
  it('matches If-None-Match and stays stable for the same payload', () => {
    const tag = weakEtag({ data: { hours: 8 } });
    expect(tag).toMatch(/^W\/"/);
    expect(etagMatches(tag ?? '', tag ?? '')).toBe(true);
    expect(etagMatches(`W/"other", ${tag}`, tag ?? '')).toBe(true);
    expect(weakEtag({ data: { hours: 8 } })).toBe(tag);
  });
});
