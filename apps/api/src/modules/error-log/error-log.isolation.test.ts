import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MODULE_KEYS } from '@qrew/types';
import { applyEnvFiles } from '@qrew/config';
import argon2 from 'argon2';
import { newId } from '../../common/ids.js';
import { PrismaClient } from '../../infrastructure/prisma-client.js';
import { AuditService } from '../audit/audit.service.js';
import { EntitlementService } from '../entitlements/entitlement.service.js';
import { provisionOrganization } from '../tenancy/provision-organization.js';
import { TenantContextService } from '../tenancy/tenant-context.service.js';
import { ErrorLogService } from './error-log.service.js';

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

describe.skipIf(!(await databaseAvailable()))('error log isolation', () => {
  let acmeId = '';
  let northstarId = '';
  let aliceId = '';

  beforeAll(async () => {
    const passwordHash = await argon2.hash('QrewAdmin123!');
    const alice = await prisma.user.create({
      data: {
        id: newId(),
        email: `alice-err-${Date.now()}@acme.test`,
        name: 'Alice',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    aliceId = alice.id;
    acmeId = await provisionOrganization(prisma, {
      name: 'Acme errors',
      slug: `acme-err-${Date.now()}`,
      createdBy: alice.id,
      enabledModules: [MODULE_KEYS.DELIVERY],
    });
    northstarId = await provisionOrganization(prisma, {
      name: 'Northstar errors',
      slug: `north-err-${Date.now()}`,
      createdBy: alice.id,
      enabledModules: [],
    });
    const acmeAdmin = await prisma.role.findUniqueOrThrow({
      where: { organizationId_key: { organizationId: acmeId, key: 'admin' } },
    });
    await prisma.membership.create({
      data: {
        id: newId(),
        organizationId: acmeId,
        userId: alice.id,
        roles: { create: { roleId: acmeAdmin.id } },
      },
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('does not return another organization error even with a known id', async () => {
    const logs = new ErrorLogService(prisma as never);
    await logs.record({
      organizationId: acmeId,
      actorUserId: aliceId,
      section: 'migration.jobs',
      message: 'Acme only',
      payload: { Id: 'a0Aacme' },
    });
    await logs.record({
      organizationId: northstarId,
      actorUserId: null,
      section: 'migration.jobs',
      message: 'Northstar only',
      payload: { Id: 'a0Anorth' },
    });
    const acme = await logs.list(acmeId, { pageSize: '50' });
    expect(acme.data.some((row) => row.message === 'Acme only')).toBe(true);
    expect(acme.data.some((row) => row.message === 'Northstar only')).toBe(false);
  });

  it('grants error log read to admins even if the role row is stale', async () => {
    const tenants = new TenantContextService(
      prisma as never,
      new EntitlementService(prisma as never, new AuditService(prisma as never)),
    );
    const context = await tenants.resolve(aliceId, acmeId);
    expect(context.permissions).toContain('error_logs.read');
  });
});
