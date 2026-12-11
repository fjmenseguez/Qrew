import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MODULE_KEYS } from '@qrew/types';
import { applyEnvFiles } from '@qrew/config';
import argon2 from 'argon2';
import { newId } from '../../common/ids.js';
import { PrismaClient } from '../../infrastructure/prisma-client.js';
import { AuditService } from '../audit/audit.service.js';
import { DomainEventService } from '../events/domain-event.service.js';
import { provisionOrganization } from '../tenancy/provision-organization.js';
import { AutomationService } from './automation.service.js';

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

describe.skipIf(!(await databaseAvailable()))('automation tenant isolation', () => {
  let northstarId = '';
  let workflowId = '';
  let automation: AutomationService;
  let events: DomainEventService;

  beforeAll(async () => {
    const audit = new AuditService(prisma as never);
    events = new DomainEventService(audit);
    automation = new AutomationService(prisma as never, events);
    const passwordHash = await argon2.hash('QrewAdmin123!');
    const alice = await prisma.user.create({
      data: {
        id: newId(),
        email: `alice-auto-${Date.now()}@acme.test`,
        name: 'Alice Auto',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const bob = await prisma.user.create({
      data: {
        id: newId(),
        email: `bob-auto-${Date.now()}@northstar.test`,
        name: 'Bob Auto',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const acmeId = await provisionOrganization(prisma, {
      name: 'Acme Auto',
      slug: `acme-auto-${Date.now()}`,
      createdBy: alice.id,
      enabledModules: [MODULE_KEYS.AUTOMATION],
    });
    northstarId = await provisionOrganization(prisma, {
      name: 'Northstar Auto',
      slug: `northstar-auto-${Date.now()}`,
      createdBy: bob.id,
      enabledModules: [MODULE_KEYS.AUTOMATION],
    });
    const workflow = await automation.create(acmeId, alice.id, {
      name: 'Notify on project',
      triggerType: 'ENTITY_CREATED',
      triggerEntity: 'delivery_project',
      actions: [{ type: 'notify', title: 'New project' }],
    });
    workflowId = workflow.id;
  });

  afterAll(async () => {
    await events?.onModuleDestroy();
    await prisma.$disconnect();
  });

  it('does not return another organization workflow even with a known id', async () => {
    await expect(automation.get(northstarId, workflowId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
