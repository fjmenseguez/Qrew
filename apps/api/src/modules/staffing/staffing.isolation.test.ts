import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MODULE_KEYS, STAFFING_FEATURE_KEYS } from '@qrew/types';
import { applyEnvFiles } from '@qrew/config';
import argon2 from 'argon2';
import { newId } from '../../common/ids.js';
import { PrismaClient } from '../../infrastructure/prisma-client.js';
import { AuditService } from '../audit/audit.service.js';
import { DomainEventService } from '../events/domain-event.service.js';
import { provisionOrganization } from '../tenancy/provision-organization.js';
import { TalentService } from '../talent/talent.service.js';
import { StaffingService } from './staffing.service.js';
import { ApiKeyService } from '../identity/api-key.service.js';
import { TenantContextService } from '../tenancy/tenant-context.service.js';
import { EntitlementService } from '../entitlements/entitlement.service.js';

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

describe.skipIf(!(await databaseAvailable()))('staffing tenant isolation', () => {
  let acmeId = '';
  let northstarId = '';
  let aliceId = '';
  let personId = '';
  let requestId = '';
  let allocationId = '';
  let staffing: StaffingService;
  let events: DomainEventService;
  const modules = [MODULE_KEYS.TALENT, MODULE_KEYS.STAFFING];
  const adminPermissions = ['staffing.write', 'staffing.allocations.override'];

  beforeAll(async () => {
    const audit = new AuditService(prisma as never);
    events = new DomainEventService(audit);
    staffing = new StaffingService(prisma as never, events);
    const talent = new TalentService(prisma as never, events);
    const passwordHash = await argon2.hash('QrewAdmin123!');
    const alice = await prisma.user.create({
      data: {
        id: newId(),
        email: `alice-staff-${Date.now()}@acme.test`,
        name: 'Alice Staff',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const bob = await prisma.user.create({
      data: {
        id: newId(),
        email: `bob-staff-${Date.now()}@northstar.test`,
        name: 'Bob Staff',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    aliceId = alice.id;
    acmeId = await provisionOrganization(prisma, {
      name: 'Acme Staff',
      slug: `acme-staff-${Date.now()}`,
      createdBy: alice.id,
      enabledModules: [MODULE_KEYS.TALENT, MODULE_KEYS.STAFFING],
    });
    northstarId = await provisionOrganization(prisma, {
      name: 'Northstar Staff',
      slug: `northstar-staff-${Date.now()}`,
      createdBy: bob.id,
      enabledModules: [MODULE_KEYS.TALENT, MODULE_KEYS.STAFFING],
    });
    await prisma.organizationFeature.createMany({
      data: STAFFING_FEATURE_KEYS.flatMap((featureKey) => [
        { organizationId: acmeId, featureKey, enabled: true },
        { organizationId: northstarId, featureKey, enabled: true },
      ]),
    });
    const person = await talent.createPerson(acmeId, aliceId, {
      firstName: 'Maya',
      lastName: 'Chen',
      email: `maya-staff-${Date.now()}@acme.test`,
    });
    personId = person.id;
    const request = await staffing.createRequest(acmeId, aliceId, { title: 'Platform squad' }, modules);
    requestId = request.id;
    const allocation = await staffing.createAllocation(acmeId, aliceId, adminPermissions, modules, {
      talentProfileId: personId,
      requestId,
      startDate: '2026-09-15',
      percent: 50,
    });
    allocationId = allocation.id;
  });

  afterAll(async () => {
    await events?.onModuleDestroy();
    await prisma.$disconnect();
  });

  it('does not return another organization staffing request even with a known id', async () => {
    await expect(staffing.getRequest(northstarId, requestId, modules)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('does not return another organization allocation even with a known id', async () => {
    await expect(
      staffing.updateAllocation(northstarId, aliceId, allocationId, adminPermissions, modules, { percent: 10 }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('does not return another organization availability even with a known talent id', async () => {
    await expect(staffing.getAvailability(northstarId, personId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('does not match another organization request even with a known id', async () => {
    await expect(staffing.matches(northstarId, requestId, [...STAFFING_FEATURE_KEYS])).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

describe.skipIf(!(await databaseAvailable()))('api key tenant isolation', () => {
  it('does not revoke another organization API key even with a known id', async () => {
    const audit = new AuditService(prisma as never);
    const entitlements = new EntitlementService(prisma as never, audit);
    const tenants = new TenantContextService(prisma as never, entitlements);
    const keys = new ApiKeyService(prisma as never, audit, tenants);
    const passwordHash = await argon2.hash('QrewAdmin123!');
    const owner = await prisma.user.create({
      data: {
        id: newId(),
        email: `alice-key-${Date.now()}@acme.test`,
        name: 'Alice Keys',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const other = await prisma.user.create({
      data: {
        id: newId(),
        email: `bob-key-${Date.now()}@northstar.test`,
        name: 'Bob Keys',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const acmeId = await provisionOrganization(prisma, {
      name: 'Acme Keys',
      slug: `acme-keys-${Date.now()}`,
      createdBy: owner.id,
      enabledModules: [],
    });
    const northstarId = await provisionOrganization(prisma, {
      name: 'Northstar Keys',
      slug: `northstar-keys-${Date.now()}`,
      createdBy: other.id,
      enabledModules: [],
    });
    const adminRole = await prisma.role.findUniqueOrThrow({
      where: { organizationId_key: { organizationId: acmeId, key: 'admin' } },
    });
    await prisma.membership.create({
      data: {
        id: newId(),
        organizationId: acmeId,
        userId: owner.id,
        roles: { create: { roleId: adminRole.id } },
      },
    });
    const created = await keys.create(acmeId, owner.id, { name: 'CI', roleKey: 'admin' });
    await expect(keys.revoke(northstarId, other.id, created.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const context = await keys.authenticate(created.token);
    expect(context.organizationId).toBe(acmeId);
    expect(context.organizationId).not.toBe(northstarId);
  });
});
