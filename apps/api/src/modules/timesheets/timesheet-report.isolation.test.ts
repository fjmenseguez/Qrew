import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MODULE_KEYS, PERMISSIONS } from '@qrew/types';
import { applyEnvFiles } from '@qrew/config';
import argon2 from 'argon2';
import { newId } from '../../common/ids.js';
import { PrismaClient } from '../../infrastructure/prisma-client.js';
import { provisionOrganization } from '../tenancy/provision-organization.js';
import { TimesheetReportService } from './timesheet-report.service.js';
import type { RequestContext } from '../../common/request-context.js';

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

describe.skipIf(!(await databaseAvailable()))('timesheet hours report isolation', () => {
  let acmeCtx: RequestContext;
  let northstarCtx: RequestContext;
  let reports: TimesheetReportService;

  beforeAll(async () => {
    reports = new TimesheetReportService(prisma as never);
    const passwordHash = await argon2.hash('QrewAdmin123!');
    const alice = await prisma.user.create({
      data: {
        id: newId(),
        email: `alice-hours-${Date.now()}@acme.test`,
        name: 'Alice Hours',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const bob = await prisma.user.create({
      data: {
        id: newId(),
        email: `bob-hours-${Date.now()}@northstar.test`,
        name: 'Bob Hours',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const acmeId = await provisionOrganization(prisma, {
      name: 'Acme Hours',
      slug: `acme-hours-${Date.now()}`,
      createdBy: alice.id,
      enabledModules: [MODULE_KEYS.TIMESHEETS, MODULE_KEYS.TALENT, MODULE_KEYS.DELIVERY],
    });
    const northstarId = await provisionOrganization(prisma, {
      name: 'Northstar Hours',
      slug: `northstar-hours-${Date.now()}`,
      createdBy: bob.id,
      enabledModules: [MODULE_KEYS.TIMESHEETS, MODULE_KEYS.TALENT, MODULE_KEYS.DELIVERY],
    });
    const talent = await prisma.talentProfile.create({
      data: {
        id: newId(),
        organizationId: acmeId,
        firstName: 'Maya',
        lastName: 'Chen',
        email: `maya-hours-${Date.now()}@acme.test`,
        createdBy: alice.id,
      },
    });
    const otherTalent = await prisma.talentProfile.create({
      data: {
        id: newId(),
        organizationId: northstarId,
        firstName: 'Other',
        lastName: 'Org',
        email: `other-hours-${Date.now()}@northstar.test`,
        createdBy: bob.id,
      },
    });
    const sheet = await prisma.timesheet.create({
      data: {
        id: newId(),
        organizationId: acmeId,
        talentProfileId: talent.id,
        periodStart: new Date('2026-12-14'),
        periodEnd: new Date('2026-12-20'),
        createdBy: alice.id,
      },
    });
    const otherSheet = await prisma.timesheet.create({
      data: {
        id: newId(),
        organizationId: northstarId,
        talentProfileId: otherTalent.id,
        periodStart: new Date('2026-12-14'),
        periodEnd: new Date('2026-12-20'),
        createdBy: bob.id,
      },
    });
    await prisma.timesheetEntry.create({
      data: {
        id: newId(),
        timesheetId: sheet.id,
        workDate: new Date('2026-12-15'),
        minutes: 480,
        description: '1.Regular',
        billable: true,
      },
    });
    await prisma.timesheetEntry.create({
      data: {
        id: newId(),
        timesheetId: otherSheet.id,
        workDate: new Date('2026-12-15'),
        minutes: 999,
        description: 'Secret',
        billable: true,
      },
    });
    const base = {
      requestId: 'test',
      membershipId: newId(),
      roles: ['admin'],
      permissions: [PERMISSIONS.TIMESHEETS_READ, PERMISSIONS.FINANCE_READ],
      modules: [MODULE_KEYS.TIMESHEETS],
      features: [],
    };
    acmeCtx = { ...base, organizationId: acmeId, userId: alice.id };
    northstarCtx = { ...base, organizationId: northstarId, userId: bob.id };
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('does not include another organization hours', async () => {
    const acme = await reports.hoursReport(acmeCtx, '2026-12');
    const north = await reports.hoursReport(northstarCtx, '2026-12');
    expect(acme.totals.hours).toBe(8);
    expect(north.totals.hours).toBe(16.65);
    expect(acme.items.some((row) => row.item === 'Secret')).toBe(false);
    expect(north.items.some((row) => row.item === '1.Regular')).toBe(false);
  });
});
