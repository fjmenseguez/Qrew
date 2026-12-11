import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MODULE_KEYS } from '@qrew/types';
import { applyEnvFiles } from '@qrew/config';
import argon2 from 'argon2';
import { newId } from '../../common/ids.js';
import { PrismaClient } from '../../infrastructure/prisma-client.js';
import { AuditService } from '../audit/audit.service.js';
import { DomainEventService } from '../events/domain-event.service.js';
import { provisionOrganization } from '../tenancy/provision-organization.js';
import { DeliveryService } from './delivery.service.js';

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

describe.skipIf(!(await databaseAvailable()))('delivery tenant isolation', () => {
  let acmeId = '';
  let northstarId = '';
  let aliceId = '';
  let projectId = '';
  let delivery: DeliveryService;
  let events: DomainEventService;
  const modules = [MODULE_KEYS.DELIVERY];

  beforeAll(async () => {
    const audit = new AuditService(prisma as never);
    events = new DomainEventService(audit);
    delivery = new DeliveryService(prisma as never, events);
    const passwordHash = await argon2.hash('QrewAdmin123!');
    const alice = await prisma.user.create({
      data: {
        id: newId(),
        email: `alice-delivery-${Date.now()}@acme.test`,
        name: 'Alice Delivery',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const bob = await prisma.user.create({
      data: {
        id: newId(),
        email: `bob-delivery-${Date.now()}@northstar.test`,
        name: 'Bob Delivery',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    aliceId = alice.id;
    acmeId = await provisionOrganization(prisma, {
      name: 'Acme Delivery',
      slug: `acme-delivery-${Date.now()}`,
      createdBy: alice.id,
      enabledModules: [MODULE_KEYS.DELIVERY],
    });
    northstarId = await provisionOrganization(prisma, {
      name: 'Northstar Delivery',
      slug: `northstar-delivery-${Date.now()}`,
      createdBy: bob.id,
      enabledModules: [MODULE_KEYS.DELIVERY],
    });
    const project = await delivery.createProject(acmeId, aliceId, { name: 'Platform engagement' }, modules);
    projectId = project.id;
  });

  afterAll(async () => {
    await events?.onModuleDestroy();
    await prisma.$disconnect();
  });

  it('does not return another organization project even with a known id', async () => {
    await expect(delivery.getProject(northstarId, projectId, modules)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
