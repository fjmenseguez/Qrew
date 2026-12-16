import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MODULE_KEYS, PERMISSIONS } from '@qrew/types';
import { applyEnvFiles } from '@qrew/config';
import argon2 from 'argon2';
import { newId } from '../../common/ids.js';
import { PrismaClient } from '../../infrastructure/prisma-client.js';
import { AuditService } from '../audit/audit.service.js';
import { DomainEventService } from '../events/domain-event.service.js';
import { provisionOrganization } from '../tenancy/provision-organization.js';
import { TalentService } from '../talent/talent.service.js';
import { TimesheetService } from './timesheet.service.js';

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

describe.skipIf(!(await databaseAvailable()))('timesheet tenant isolation', () => {
  let northstarId = '';
  let sheetId = '';
  let timesheets: TimesheetService;
  let events: DomainEventService;
  const modules = [MODULE_KEYS.TALENT, MODULE_KEYS.TIMESHEETS];

  beforeAll(async () => {
    const audit = new AuditService(prisma as never);
    events = new DomainEventService(audit);
    timesheets = new TimesheetService(prisma as never, events);
    const talent = new TalentService(prisma as never, events);
    const passwordHash = await argon2.hash('QrewAdmin123!');
    const alice = await prisma.user.create({
      data: {
        id: newId(),
        email: `alice-time-${Date.now()}@acme.test`,
        name: 'Alice Time',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const bob = await prisma.user.create({
      data: {
        id: newId(),
        email: `bob-time-${Date.now()}@northstar.test`,
        name: 'Bob Time',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const acmeId = await provisionOrganization(prisma, {
      name: 'Acme Time',
      slug: `acme-time-${Date.now()}`,
      createdBy: alice.id,
      enabledModules: [MODULE_KEYS.TALENT, MODULE_KEYS.TIMESHEETS],
    });
    northstarId = await provisionOrganization(prisma, {
      name: 'Northstar Time',
      slug: `northstar-time-${Date.now()}`,
      createdBy: bob.id,
      enabledModules: [MODULE_KEYS.TALENT, MODULE_KEYS.TIMESHEETS],
    });
    const person = await talent.createPerson(acmeId, alice.id, {
      firstName: 'Maya',
      lastName: 'Chen',
      email: `maya-time-${Date.now()}@acme.test`,
    });
    const acmeCtx = {
      organizationId: acmeId,
      userId: alice.id,
      membershipId: newId(),
      roles: ['admin'],
      permissions: [PERMISSIONS.TIMESHEETS_READ, PERMISSIONS.TIMESHEETS_WRITE],
      modules,
      features: [],
    };
    const sheet = await timesheets.create(acmeCtx, { talentProfileId: person.id, periodStart: '2026-09-14' });
    sheetId = sheet.id;
  });

  afterAll(async () => {
    await events?.onModuleDestroy();
    await prisma.$disconnect();
  });

  it('does not return another organization timesheet even with a known id', async () => {
    const northstarCtx = {
      organizationId: northstarId,
      userId: newId(),
      membershipId: newId(),
      roles: ['admin'],
      permissions: [PERMISSIONS.TIMESHEETS_READ],
      modules,
      features: [],
    };
    await expect(timesheets.get(northstarCtx, sheetId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
