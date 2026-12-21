/** Supabase session pooler allows 15 clients total. Prisma 8 defaults to 10 per process. */
export function limitDatabasePoolUrl(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.searchParams.set('connection_limit', '1');
    parsed.searchParams.set('pool_size', '1');
    if (!parsed.searchParams.has('connect_timeout')) {
      parsed.searchParams.set('connect_timeout', '10');
    }
    if (!parsed.searchParams.has('pool_timeout')) {
      parsed.searchParams.set('pool_timeout', '10');
    }
    return parsed.href;
  } catch {
    return url;
  }
}
