import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MODULE_KEYS, TALENT_FEATURE_KEYS } from '@qrew/types';
import { applyEnvFiles } from '@qrew/config';
import argon2 from 'argon2';
import { newId } from '../../common/ids.js';
import { PrismaClient } from '../../infrastructure/prisma-client.js';
import { AuditService } from '../audit/audit.service.js';
import { DomainEventService } from '../events/domain-event.service.js';
import { provisionOrganization } from '../tenancy/provision-organization.js';
import { TalentService } from './talent.service.js';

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

describe.skipIf(!(await databaseAvailable()))('talent tenant isolation', () => {
  let acmeId = '';
  let northstarId = '';
  let aliceId = '';
  let personId = '';
  let talent: TalentService;
  let events: DomainEventService;
  const features = [...TALENT_FEATURE_KEYS];

  beforeAll(async () => {
    const audit = new AuditService(prisma as never);
    events = new DomainEventService(audit);
    talent = new TalentService(prisma as never, events);
    const passwordHash = await argon2.hash('QrewAdmin123!');
    const alice = await prisma.user.create({
      data: {
        id: newId(),
        email: `alice-talent-${Date.now()}@acme.test`,
        name: 'Alice Talent',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const bob = await prisma.user.create({
      data: {
        id: newId(),
        email: `bob-talent-${Date.now()}@northstar.test`,
        name: 'Bob Talent',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    aliceId = alice.id;
    acmeId = await provisionOrganization(prisma, {
      name: 'Acme Talent',
      slug: `acme-talent-${Date.now()}`,
      createdBy: alice.id,
      enabledModules: [MODULE_KEYS.TALENT],
    });
    northstarId = await provisionOrganization(prisma, {
      name: 'Northstar Talent',
      slug: `northstar-talent-${Date.now()}`,
      createdBy: bob.id,
      enabledModules: [MODULE_KEYS.TALENT],
    });
    await prisma.organizationFeature.createMany({
      data: TALENT_FEATURE_KEYS.flatMap((featureKey) => [
        { organizationId: acmeId, featureKey, enabled: true },
        { organizationId: northstarId, featureKey, enabled: true },
      ]),
    });
    const person = await talent.createPerson(acmeId, aliceId, {
      firstName: 'Maya',
      lastName: 'Chen',
      email: `maya-${Date.now()}@acme.test`,
      department: 'Engineering',
      jobTitle: 'Staff Engineer',
    });
    personId = person.id;
  });

  afterAll(async () => {
    await events?.onModuleDestroy();
    await prisma.$disconnect();
  });

  it('does not return another organization talent profile even with a known id', async () => {
    await expect(talent.getPerson(northstarId, personId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('does not archive another organization talent profile even with a known id', async () => {
    await expect(talent.archivePerson(northstarId, aliceId, personId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('does not add a skill to another organization profile even with a known id', async () => {
    await expect(
      talent.addSkill(northstarId, aliceId, personId, features, { name: 'TypeScript' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('does not add a certification to another organization profile even with a known id', async () => {
    await expect(
      talent.addCertification(northstarId, aliceId, personId, { name: 'AWS SAP' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('does not create a talent profile from another organization placement', async () => {
    const result = await talent.createFromPlacement(northstarId, aliceId, personId);
    expect(result).toBeNull();
  });

  it('keeps skill matrix scoped to the requesting organization', async () => {
    await talent.addSkill(acmeId, aliceId, personId, features, { name: `Go-${Date.now()}` });
    const matrix = await talent.matrix(northstarId, features, {});
    expect(matrix.people.find((row) => row.id === personId)).toBeUndefined();
  });

  it('does not return another organization performance cycle even with a known id', async () => {
    const cycle = await talent.createCycle(acmeId, aliceId, features, {
      name: 'H2 Review',
      periodStart: '2026-07-01',
      periodEnd: '2026-12-31',
    });
    await expect(talent.getCycle(northstarId, cycle.id, features)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('does not create a profile from hire when TALENT is disabled', async () => {
    await prisma.organizationModule.update({
      where: { organizationId_moduleKey: { organizationId: acmeId, moduleKey: MODULE_KEYS.TALENT } },
      data: { enabled: false },
    });
    const skipped = await talent.createFromPlacement(acmeId, aliceId, newId());
    expect(skipped).toBeNull();
    await prisma.organizationModule.update({
      where: { organizationId_moduleKey: { organizationId: acmeId, moduleKey: MODULE_KEYS.TALENT } },
      data: { enabled: true },
    });
  });
});
