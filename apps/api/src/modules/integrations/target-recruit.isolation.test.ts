import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MODULE_KEYS } from '@qrew/types';
import { applyEnvFiles } from '@qrew/config';
import argon2 from 'argon2';
import { newId } from '../../common/ids.js';
import { PrismaClient } from '../../infrastructure/prisma-client.js';
import { provisionOrganization } from '../tenancy/provision-organization.js';
import { upsertTargetRecruitCandidate, upsertTargetRecruitJob } from './target-recruit-sync.js';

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

describe.skipIf(!(await databaseAvailable()))('TargetRecruit tenant isolation', () => {
  let acmeId = '';
  let northstarId = '';
  let aliceId = '';

  beforeAll(async () => {
    const passwordHash = await argon2.hash('QrewAdmin123!');
    const alice = await prisma.user.create({
      data: {
        id: newId(),
        email: `alice-tr-${Date.now()}@acme.test`,
        name: 'Alice TR',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const bob = await prisma.user.create({
      data: {
        id: newId(),
        email: `bob-tr-${Date.now()}@northstar.test`,
        name: 'Bob TR',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    aliceId = alice.id;
    acmeId = await provisionOrganization(prisma, {
      name: 'Acme TR',
      slug: `acme-tr-${Date.now()}`,
      createdBy: alice.id,
      enabledModules: [MODULE_KEYS.RECRUITING],
    });
    northstarId = await provisionOrganization(prisma, {
      name: 'Northstar TR',
      slug: `northstar-tr-${Date.now()}`,
      createdBy: bob.id,
      enabledModules: [MODULE_KEYS.RECRUITING],
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('does not mutate another organization job or candidate with the same Salesforce Id', async () => {
    await upsertTargetRecruitJob(prisma as never, northstarId, aliceId, {
      externalId: 'a0Jshared',
      title: 'Northstar only',
      description: null,
      status: 'OPEN',
      employmentType: 'FULL_TIME',
      openings: 1,
      location: null,
      compensationMin: null,
      compensationMax: null,
      accountExternalId: null,
    });
    await upsertTargetRecruitJob(prisma as never, acmeId, aliceId, {
      externalId: 'a0Jshared',
      title: 'Acme job',
      description: null,
      status: 'OPEN',
      employmentType: 'FULL_TIME',
      openings: 1,
      location: null,
      compensationMin: null,
      compensationMax: null,
      accountExternalId: null,
    });

    const northJob = await prisma.job.findFirst({
      where: { organizationId: northstarId, externalId: 'a0Jshared' },
    });
    const acmeJob = await prisma.job.findFirst({
      where: { organizationId: acmeId, externalId: 'a0Jshared' },
    });
    expect(northJob?.title).toBe('Northstar only');
    expect(acmeJob?.title).toBe('Acme job');
    expect(northJob?.id).not.toBe(acmeJob?.id);

    await upsertTargetRecruitCandidate(prisma as never, northstarId, aliceId, {
      externalId: '003shared',
      firstName: 'Kept',
      lastName: 'North',
      email: `kept-${Date.now()}@northstar.test`,
      phone: null,
      location: null,
      currentTitle: null,
      linkedinUrl: null,
      source: 'TARGET_RECRUIT',
    });
    await upsertTargetRecruitCandidate(prisma as never, acmeId, aliceId, {
      externalId: '003shared',
      firstName: 'Acme',
      lastName: 'Cand',
      email: `acme-${Date.now()}@acme.test`,
      phone: null,
      location: null,
      currentTitle: null,
      linkedinUrl: null,
      source: 'TARGET_RECRUIT',
    });

    const northCand = await prisma.candidate.findFirst({
      where: { organizationId: northstarId, externalId: '003shared' },
    });
    const acmeCand = await prisma.candidate.findFirst({
      where: { organizationId: acmeId, externalId: '003shared' },
    });
    expect(northCand?.firstName).toBe('Kept');
    expect(acmeCand?.firstName).toBe('Acme');
  });
});
