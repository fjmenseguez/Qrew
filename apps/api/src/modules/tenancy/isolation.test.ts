import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MODULE_KEYS } from '@qrew/types';
import { applyEnvFiles } from '@qrew/config';
import argon2 from 'argon2';
import { AuditService } from '../audit/audit.service.js';
import { EntitlementService } from '../entitlements/entitlement.service.js';
import { newId } from '../../common/ids.js';
import { PrismaClient } from '../../infrastructure/prisma-client.js';
import { MembershipService } from './membership.service.js';
import { provisionOrganization } from './provision-organization.js';
import { TenantContextService } from './tenant-context.service.js';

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

describe.skipIf(!(await databaseAvailable()))('tenant isolation', () => {
  let acmeId = '';
  let northstarId = '';
  let aliceId = '';
  let bobMembershipId = '';

  beforeAll(async () => {
    const passwordHash = await argon2.hash('QrewAdmin123!');
    const alice = await prisma.user.create({
      data: {
        id: newId(),
        email: `alice-${Date.now()}@acme.test`,
        name: 'Alice',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const bob = await prisma.user.create({
      data: {
        id: newId(),
        email: `bob-${Date.now()}@northstar.test`,
        name: 'Bob',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    aliceId = alice.id;
    acmeId = await provisionOrganization(prisma, {
      name: 'Acme',
      slug: `acme-${Date.now()}`,
      createdBy: alice.id,
      enabledModules: [MODULE_KEYS.RECRUITING],
    });
    northstarId = await provisionOrganization(prisma, {
      name: 'Northstar',
      slug: `northstar-${Date.now()}`,
      createdBy: bob.id,
      enabledModules: [],
    });

    const acmeAdmin = await prisma.role.findUniqueOrThrow({
      where: { organizationId_key: { organizationId: acmeId, key: 'admin' } },
    });
    const northAdmin = await prisma.role.findUniqueOrThrow({
      where: { organizationId_key: { organizationId: northstarId, key: 'admin' } },
    });
    await prisma.membership.create({
      data: {
        id: newId(),
        organizationId: acmeId,
        userId: alice.id,
        roles: { create: { roleId: acmeAdmin.id } },
      },
    });
    const bobMembership = await prisma.membership.create({
      data: {
        id: newId(),
        organizationId: northstarId,
        userId: bob.id,
        roles: { create: { roleId: northAdmin.id } },
      },
    });
    bobMembershipId = bobMembership.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('does not resolve a user into another organization even with a known id', async () => {
    const tenants = new TenantContextService(
      prisma as never,
      new EntitlementService(prisma as never, new AuditService(prisma as never)),
    );
    await expect(tenants.resolve(aliceId, northstarId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('cannot read another tenant membership by id', async () => {
    const memberships = new MembershipService(
      prisma as never,
      new AuditService(prisma as never),
    );
    const sneaky = await memberships.findById(acmeId, bobMembershipId);
    expect(sneaky).toBeNull();
    const visible = await memberships.list(acmeId);
    expect(visible.data.every((row) => row.email.includes('@acme.test'))).toBe(true);
  });

  it('enables recruiting for one tenant and denies it for the other', async () => {
    const entitlements = new EntitlementService(
      prisma as never,
      new AuditService(prisma as never),
    );
    await expect(entitlements.assertModule(acmeId, MODULE_KEYS.RECRUITING)).resolves.toBeUndefined();
    await expect(entitlements.assertModule(northstarId, MODULE_KEYS.RECRUITING)).rejects.toMatchObject({
      code: 'MODULE_NOT_ENABLED',
    });
  });
});
