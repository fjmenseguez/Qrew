import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MODULE_KEYS, PERMISSIONS } from '@qrew/types';
import { applyEnvFiles } from '@qrew/config';
import argon2 from 'argon2';
import { newId } from '../../common/ids.js';
import { PrismaClient } from '../../infrastructure/prisma-client.js';
import { AuditService } from '../audit/audit.service.js';
import { DomainEventService } from '../events/domain-event.service.js';
import { provisionOrganization } from '../tenancy/provision-organization.js';
import { HiringService } from './hiring.service.js';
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

describe.skipIf(!(await databaseAvailable()))('hiring tenant isolation', () => {
  let acmeId = '';
  let northstarId = '';
  let aliceId = '';
  let acmeInterviewId = '';
  let acmeOfferId = '';
  let hiring: HiringService;
  let events: DomainEventService;
  const adminPermissions = Object.values(PERMISSIONS);

  beforeAll(async () => {
    const audit = new AuditService(prisma as never);
    const recruiting = new RecruitingService(prisma as never, audit);
    events = new DomainEventService(audit);
    hiring = new HiringService(prisma as never, recruiting, events);
    const passwordHash = await argon2.hash('QrewAdmin123!');
    const alice = await prisma.user.create({
      data: {
        id: newId(),
        email: `alice-hire-${Date.now()}@acme.test`,
        name: 'Alice Hire',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const bob = await prisma.user.create({
      data: {
        id: newId(),
        email: `bob-hire-${Date.now()}@northstar.test`,
        name: 'Bob Hire',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    aliceId = alice.id;
    acmeId = await provisionOrganization(prisma, {
      name: 'Acme Hire',
      slug: `acme-hire-${Date.now()}`,
      createdBy: alice.id,
      enabledModules: [MODULE_KEYS.RECRUITING],
    });
    northstarId = await provisionOrganization(prisma, {
      name: 'Northstar Hire',
      slug: `northstar-hire-${Date.now()}`,
      createdBy: bob.id,
      enabledModules: [MODULE_KEYS.RECRUITING],
    });
    const candidate = await recruiting.createCandidate(acmeId, aliceId, {
      firstName: 'Maya',
      lastName: 'Chen',
      email: `maya-hire-${Date.now()}@example.test`,
    });
    const job = await recruiting.createJob(acmeId, aliceId, {
      title: 'Senior Frontend Engineer',
      status: 'OPEN',
    });
    const submission = await recruiting.createSubmission(acmeId, aliceId, {
      candidateId: candidate.id,
      jobId: job.id,
    });
    const interview = await hiring.createInterview(acmeId, aliceId, {
      submissionId: submission.id,
      scheduledAt: new Date(Date.now() + 86_400_000).toISOString(),
    });
    acmeInterviewId = interview.id;
    const offer = await hiring.createOffer(acmeId, aliceId, adminPermissions, {
      submissionId: submission.id,
      compensationAmount: 140000,
      compensationCurrency: 'USD',
    });
    acmeOfferId = offer.id;
  });

  afterAll(async () => {
    await events?.onModuleDestroy();
    await prisma.$disconnect();
  });

  it('does not return another organization interview even with a known id', async () => {
    await expect(hiring.getInterview(northstarId, acmeInterviewId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('does not return another organization offer even with a known id', async () => {
    await expect(hiring.getOffer(northstarId, acmeOfferId, adminPermissions)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('does not complete another organization interview even with a known id', async () => {
    await expect(hiring.completeInterview(northstarId, aliceId, acmeInterviewId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('masks compensation without recruiting.offers.sensitive', async () => {
    const offer = await hiring.getOffer(acmeId, acmeOfferId, [PERMISSIONS.OFFERS_READ]);
    expect(offer.compensationAmount).toBeNull();
    expect(offer.compensationCurrency).toBeNull();
  });
});
