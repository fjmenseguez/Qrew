import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MODULE_KEYS } from '@qrew/types';
import { applyEnvFiles } from '@qrew/config';
import argon2 from 'argon2';
import { newId } from '../../common/ids.js';
import { PrismaClient } from '../../infrastructure/prisma-client.js';
import { AuditService } from '../audit/audit.service.js';
import { provisionOrganization } from '../tenancy/provision-organization.js';
import { FinanceService } from './finance.service.js';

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

describe.skipIf(!(await databaseAvailable()))('finance tenant isolation', () => {
  let acmeId = '';
  let northstarId = '';
  let finance: FinanceService;

  beforeAll(async () => {
    const audit = new AuditService(prisma as never);
    finance = new FinanceService(prisma as never, audit);
    const passwordHash = await argon2.hash('QrewAdmin123!');
    const alice = await prisma.user.create({
      data: {
        id: newId(),
        email: `alice-fin-${Date.now()}@acme.test`,
        name: 'Alice Fin',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const bob = await prisma.user.create({
      data: {
        id: newId(),
        email: `bob-fin-${Date.now()}@northstar.test`,
        name: 'Bob Fin',
        passwordHash,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    acmeId = await provisionOrganization(prisma, {
      name: 'Acme Fin',
      slug: `acme-fin-${Date.now()}`,
      createdBy: alice.id,
      enabledModules: [MODULE_KEYS.FINANCE],
    });
    northstarId = await provisionOrganization(prisma, {
      name: 'Northstar Fin',
      slug: `northstar-fin-${Date.now()}`,
      createdBy: bob.id,
      enabledModules: [MODULE_KEYS.FINANCE],
    });
    await finance.createRate(acmeId, alice.id, {
      scopeType: 'TALENT',
      scopeId: alice.id,
      kind: 'BILLING',
      amountCents: 18500,
      effectiveFrom: '2026-01-01',
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('does not list another organization finance rate even when the org id is known', async () => {
    const acme = await finance.listRates(acmeId);
    const other = await finance.listRates(northstarId);
    expect(acme.length).toBeGreaterThan(0);
    expect(other).toHaveLength(0);
    expect(other.find((row) => row.id === acme[0]?.id)).toBeUndefined();
  });
});
