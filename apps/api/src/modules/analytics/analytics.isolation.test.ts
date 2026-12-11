import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ANALYTICS_FEATURE_KEYS, ANALYTICS_SOURCES, MODULE_KEYS } from '@qrew/types';
import { applyEnvFiles } from '@qrew/config';
import argon2 from 'argon2';
import { newId } from '../../common/ids.js';
import { PrismaClient } from '../../infrastructure/prisma-client.js';
import { AuditService } from '../audit/audit.service.js';
import { DomainEventService } from '../events/domain-event.service.js';
import { FinanceService } from '../finance/finance.service.js';
import { provisionOrganization } from '../tenancy/provision-organization.js';
import { AnalyticsService } from './analytics.service.js';

applyEnvFiles();
const prisma = new PrismaClient();

async function databaseAvailable() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

describe.skipIf(!(await databaseAvailable()))('analytics tenant isolation', () => {
  let northstarId = '';
  let reportId = '';
  let exportId = '';
  let analytics: AnalyticsService;
  let events: DomainEventService;
  const features = [...ANALYTICS_FEATURE_KEYS];
  const acmeModules = [MODULE_KEYS.ANALYTICS, MODULE_KEYS.RECRUITING];

  beforeAll(async () => {
    const audit = new AuditService(prisma as never);
    events = new DomainEventService(audit);
    const finance = new FinanceService(prisma as never, audit);
    analytics = new AnalyticsService(prisma as never, events, finance);
    const passwordHash = await argon2.hash('QrewAdmin123!');
    const alice = await prisma.user.create({
      data: {
        id: newId(),
        email: `alice-analytics-${Date.now()}@acme.test`,
        name: 'Alice Analytics',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const bob = await prisma.user.create({
      data: {
        id: newId(),
        email: `bob-analytics-${Date.now()}@northstar.test`,
        name: 'Bob Analytics',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const acmeId = await provisionOrganization(prisma, {
      name: 'Acme Analytics',
      slug: `acme-analytics-${Date.now()}`,
      createdBy: alice.id,
      enabledModules: [MODULE_KEYS.ANALYTICS, MODULE_KEYS.RECRUITING],
    });
    northstarId = await provisionOrganization(prisma, {
      name: 'Northstar Analytics',
      slug: `northstar-analytics-${Date.now()}`,
      createdBy: bob.id,
      enabledModules: [MODULE_KEYS.ANALYTICS, MODULE_KEYS.RECRUITING],
    });
    await prisma.organizationFeature.createMany({
      data: ANALYTICS_FEATURE_KEYS.flatMap((featureKey) => [
        { organizationId: acmeId, featureKey, enabled: true },
        { organizationId: northstarId, featureKey, enabled: true },
      ]),
      skipDuplicates: true,
    });
    const report = await analytics.createReport(acmeId, alice.id, acmeModules, features, {
      name: 'Recruiting ops',
      source: ANALYTICS_SOURCES.RECRUITING,
    });
    reportId = report.id;
    const job = await analytics.createExport(acmeId, alice.id, acmeModules, features, [], {
      source: ANALYTICS_SOURCES.RECRUITING,
    });
    exportId = job.id;
  });

  afterAll(async () => {
    await events?.onModuleDestroy();
    await prisma.$disconnect();
  });

  it('does not return another organization saved report even with a known id', async () => {
    await expect(analytics.getReport(northstarId, reportId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('does not return another organization export even with a known id', async () => {
    await expect(analytics.getExport(northstarId, exportId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
