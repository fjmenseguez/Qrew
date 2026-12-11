import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MODULE_KEYS } from '@qrew/types';
import { applyEnvFiles } from '@qrew/config';
import argon2 from 'argon2';
import { newId } from '../../common/ids.js';
import { PrismaClient } from '../../infrastructure/prisma-client.js';
import { AuditService } from '../audit/audit.service.js';
import { provisionOrganization } from '../tenancy/provision-organization.js';
import { RecruitingService } from './recruiting.service.js';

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

describe.skipIf(!(await databaseAvailable()))('recruiting tenant isolation', () => {
  let acmeId = '';
  let northstarId = '';
  let aliceId = '';
  let acmeCandidateId = '';
  let recruiting: RecruitingService;

  beforeAll(async () => {
    recruiting = new RecruitingService(prisma as never, new AuditService(prisma as never));
    const passwordHash = await argon2.hash('QrewAdmin123!');
    const alice = await prisma.user.create({
      data: {
        id: newId(),
        email: `alice-rec-${Date.now()}@acme.test`,
        name: 'Alice Rec',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const bob = await prisma.user.create({
      data: {
        id: newId(),
        email: `bob-rec-${Date.now()}@northstar.test`,
        name: 'Bob Rec',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    aliceId = alice.id;
    acmeId = await provisionOrganization(prisma, {
      name: 'Acme Rec',
      slug: `acme-rec-${Date.now()}`,
      createdBy: alice.id,
      enabledModules: [MODULE_KEYS.RECRUITING],
    });
    northstarId = await provisionOrganization(prisma, {
      name: 'Northstar Rec',
      slug: `northstar-rec-${Date.now()}`,
      createdBy: bob.id,
      enabledModules: [MODULE_KEYS.RECRUITING],
    });
    const candidate = await recruiting.createCandidate(acmeId, aliceId, {
      firstName: 'Maya',
      lastName: 'Chen',
      email: `maya-${Date.now()}@example.test`,
    });
    acmeCandidateId = candidate.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('does not return another organization candidate even with a known id', async () => {
    await expect(recruiting.getCandidate(northstarId, acmeCandidateId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});
