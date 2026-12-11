import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MODULE_KEYS, PERMISSIONS } from '@qrew/types';
import { applyEnvFiles } from '@qrew/config';
import argon2 from 'argon2';
import { newId } from '../../common/ids.js';
import { PrismaClient } from '../../infrastructure/prisma-client.js';
import { AuditService } from '../audit/audit.service.js';
import { DomainEventService } from '../events/domain-event.service.js';
import { provisionOrganization } from '../tenancy/provision-organization.js';
import { CrmService } from './crm.service.js';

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

describe.skipIf(!(await databaseAvailable()))('crm tenant isolation', () => {
  let acmeId = '';
  let northstarId = '';
  let aliceId = '';
  let accountId = '';
  let contactId = '';
  let leadId = '';
  let opportunityId = '';
  let crm: CrmService;
  let events: DomainEventService;
  const adminPermissions = Object.values(PERMISSIONS);

  beforeAll(async () => {
    const audit = new AuditService(prisma as never);
    events = new DomainEventService(audit);
    crm = new CrmService(prisma as never, events);
    const passwordHash = await argon2.hash('QrewAdmin123!');
    const alice = await prisma.user.create({
      data: {
        id: newId(),
        email: `alice-crm-${Date.now()}@acme.test`,
        name: 'Alice Crm',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const bob = await prisma.user.create({
      data: {
        id: newId(),
        email: `bob-crm-${Date.now()}@northstar.test`,
        name: 'Bob Crm',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    aliceId = alice.id;
    acmeId = await provisionOrganization(prisma, {
      name: 'Acme Crm',
      slug: `acme-crm-${Date.now()}`,
      createdBy: alice.id,
      enabledModules: [MODULE_KEYS.CRM],
    });
    northstarId = await provisionOrganization(prisma, {
      name: 'Northstar Crm',
      slug: `northstar-crm-${Date.now()}`,
      createdBy: bob.id,
      enabledModules: [MODULE_KEYS.CRM],
    });
    const account = await crm.createAccount(acmeId, aliceId, { name: 'Northwind Labs' });
    accountId = account.id;
    const contact = await crm.createContact(acmeId, aliceId, {
      accountId,
      firstName: 'Priya',
      lastName: 'Shah',
      email: `priya-${Date.now()}@northwind.test`,
    });
    contactId = contact.id;
    const lead = await crm.createLead(acmeId, aliceId, {
      firstName: 'Luis',
      lastName: 'Ortega',
      email: `luis-${Date.now()}@orbit.test`,
      companyName: 'Orbit Health',
    });
    leadId = lead.id;
    const opportunity = await crm.createOpportunity(acmeId, aliceId, adminPermissions, {
      accountId,
      name: 'Staffing retainer',
      amount: 48000,
      currency: 'USD',
    });
    opportunityId = opportunity.id;
  });

  afterAll(async () => {
    await events?.onModuleDestroy();
    await prisma.$disconnect();
  });

  it('does not return another organization account even with a known id', async () => {
    await expect(crm.getAccount(northstarId, accountId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('does not return another organization contact even with a known id', async () => {
    await expect(crm.getContact(northstarId, contactId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('does not return another organization lead even with a known id', async () => {
    await expect(crm.getLead(northstarId, leadId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('does not return another organization opportunity even with a known id', async () => {
    await expect(crm.getOpportunity(northstarId, opportunityId, adminPermissions)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('does not convert another organization lead even with a known id', async () => {
    await expect(
      crm.convertLead(northstarId, aliceId, leadId, {}, adminPermissions),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('does not replace another organization opportunity pipeline', async () => {
    await crm.replacePipeline(northstarId, aliceId, [
      { key: 'OPEN', name: 'Open', outcome: 'OPEN', rail: 'info' },
      { key: 'WON', name: 'Won', outcome: 'WON', rail: 'success' },
      { key: 'LOST', name: 'Lost', outcome: 'LOST', rail: 'danger' },
    ]);
    const acme = await crm.listPipeline(acmeId);
    expect(acme.map((stage) => stage.key)).toContain('QUALIFYING');
  });
});
