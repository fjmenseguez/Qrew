import { describe, expect, it } from 'vitest';
import { prismaScriptCandidates, shouldMigrateOnBoot } from './run-migrations.js';

describe('shouldMigrateOnBoot', () => {
  it('runs on long-running boot when DATABASE_URL is set', () => {
    expect(shouldMigrateOnBoot({ DATABASE_URL: 'postgresql://user:pass@host/db' })).toBe(true);
  });

  it('skips Vercel function boot unless MIGRATE_ON_BOOT=true', () => {
    expect(
      shouldMigrateOnBoot({
        DATABASE_URL: 'postgresql://user:pass@host/db',
        VERCEL: '1',
      }),
    ).toBe(false);
    expect(
      shouldMigrateOnBoot({
        DATABASE_URL: 'postgresql://user:pass@host/db',
        VERCEL: '1',
        MIGRATE_ON_BOOT: 'true',
      }),
    ).toBe(true);
  });

  it('skips when DATABASE_URL is empty', () => {
    expect(shouldMigrateOnBoot({ DATABASE_URL: '  ', VERCEL: '1' })).toBe(false);
    expect(shouldMigrateOnBoot({})).toBe(false);
  });

  it('honors MIGRATE_ON_BOOT=false', () => {
    expect(
      shouldMigrateOnBoot({
        DATABASE_URL: 'postgresql://user:pass@host/db',
        MIGRATE_ON_BOOT: 'false',
      }),
    ).toBe(false);
  });
});

describe('prismaScriptCandidates', () => {
  it('includes the Vercel function bundle path', () => {
    const candidates = prismaScriptCandidates('/opt/api-dist/infrastructure', '/var/task');
    expect(candidates.some((file) => file.replaceAll('\\', '/').endsWith('api/_bundle/scripts/prisma.mjs'))).toBe(
      true,
    );
  });
});
