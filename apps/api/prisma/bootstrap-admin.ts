/**
 * One-off admin bootstrap for a fresh database (e.g. Supabase after migrate).
 * Does not run from seed — set BOOTSTRAP_PASSWORD explicitly.
 *
 * Example:
 *   $env:DATABASE_URL = "postgresql://postgres.ref:...@....pooler.supabase.com:5432/postgres?schema=public"
 *   $env:BOOTSTRAP_PASSWORD = "your-secure-password"
 *   pnpm --filter @qrew/api bootstrap:admin
 */
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';
import { AUTH_PROVIDERS, MODULE_KEYS, ROLE_TEMPLATES } from '@qrew/types';

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(apiRoot, '../..');
for (const file of [resolve(repoRoot, '.env'), resolve(apiRoot, '.env')]) {
  if (existsSync(file)) {
    loadDotenv({ path: file, override: false });
    break;
  }
}

function logDatabaseTarget() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is not set. Use Session pooler URI + ?schema=public');
    process.exit(1);
  }
  try {
    const parsed = new URL(url);
    console.info(`Database target: ${parsed.hostname}:${parsed.port || '5432'}${parsed.pathname}`);
  } catch {
    console.error('DATABASE_URL is not a valid URL.');
    process.exit(1);
  }
}
import { PrismaClient } from '@qrew/database';
import argon2 from 'argon2';
import { newId } from '../src/common/ids.js';
import { provisionOrganization } from '../src/modules/tenancy/provision-organization.js';

const prisma = new PrismaClient();

const ALL_MODULES = [
  MODULE_KEYS.CRM,
  MODULE_KEYS.RECRUITING,
  MODULE_KEYS.TALENT,
  MODULE_KEYS.STAFFING,
  MODULE_KEYS.DELIVERY,
  MODULE_KEYS.TIMESHEETS,
  MODULE_KEYS.FINANCE,
  MODULE_KEYS.AUTOMATION,
  MODULE_KEYS.ANALYTICS,
];

async function upsertUser(email: string, name: string, password: string) {
  const existing = await prisma.user.findUnique({ where: { email } });
  const passwordHash = await argon2.hash(password);
  const user = existing
    ? await prisma.user.update({
        where: { id: existing.id },
        data: { passwordHash, name, status: 'ACTIVE', emailVerifiedAt: new Date() },
      })
    : await prisma.user.create({
        data: {
          id: newId(),
          email,
          name,
          passwordHash,
          status: 'ACTIVE',
          emailVerifiedAt: new Date(),
        },
      });
  await prisma.userIdentity.upsert({
    where: { userId_provider: { userId: user.id, provider: AUTH_PROVIDERS.PASSWORD } },
    update: { subject: user.id },
    create: {
      id: newId(),
      userId: user.id,
      provider: AUTH_PROVIDERS.PASSWORD,
      subject: user.id,
    },
  });
  return user;
}

async function syncPermissions() {
  const permissionKeys = [...new Set(ROLE_TEMPLATES.flatMap((role) => [...role.permissions]))];
  await prisma.permission.createMany({
    data: permissionKeys.map((key) => ({ key })),
    skipDuplicates: true,
  });
  const organizations = await prisma.organization.findMany({ select: { id: true } });
  for (const organization of organizations) {
    for (const template of ROLE_TEMPLATES) {
      const role =
        (await prisma.role.findUnique({
          where: { organizationId_key: { organizationId: organization.id, key: template.key } },
        })) ??
        (await prisma.role.create({
          data: {
            id: newId(),
            organizationId: organization.id,
            key: template.key,
            name: template.name,
          },
        }));
      await prisma.rolePermission.createMany({
        data: template.permissions.map((permissionKey) => ({
          roleId: role.id,
          permissionKey,
        })),
        skipDuplicates: true,
      });
    }
  }
}

async function ensureOrgAdmin(input: {
  userId: string;
  name: string;
  slug: string;
  modules: string[];
}) {
  const existing = await prisma.organization.findUnique({ where: { slug: input.slug } });
  const organizationId =
    existing?.id ??
    (await provisionOrganization(prisma, {
      name: input.name,
      slug: input.slug,
      createdBy: input.userId,
      enabledModules: input.modules,
    }));

  const adminRole = await prisma.role.findUniqueOrThrow({
    where: { organizationId_key: { organizationId, key: 'admin' } },
  });
  const membership = await prisma.membership.findUnique({
    where: { organizationId_userId: { organizationId, userId: input.userId } },
  });
  if (!membership) {
    await prisma.membership.create({
      data: {
        id: newId(),
        organizationId,
        userId: input.userId,
        createdBy: input.userId,
        updatedBy: input.userId,
        roles: { create: { roleId: adminRole.id } },
      },
    });
  } else {
    const hasAdmin = await prisma.membershipRole.findFirst({
      where: { membershipId: membership.id, roleId: adminRole.id },
    });
    if (!hasAdmin) {
      await prisma.membershipRole.create({
        data: { membershipId: membership.id, roleId: adminRole.id },
      });
    }
  }
  for (const moduleKey of input.modules) {
    await prisma.organizationModule.upsert({
      where: { organizationId_moduleKey: { organizationId, moduleKey } },
      update: { enabled: true },
      create: { organizationId, moduleKey, enabled: true },
    });
  }
  return organizationId;
}

async function main() {
  logDatabaseTarget();

  const email = (process.env.BOOTSTRAP_EMAIL ?? 'federico.menseguez@distillery.com').trim().toLowerCase();
  const name = (process.env.BOOTSTRAP_NAME ?? 'Federico Menseguez').trim();
  const organizationName = (process.env.BOOTSTRAP_ORG_NAME ?? 'Distillery').trim();
  const slug = (process.env.BOOTSTRAP_ORG_SLUG ?? 'distillery').trim().toLowerCase();
  const password = process.env.BOOTSTRAP_PASSWORD?.trim();

  if (!password || password.length < 10) {
    const len = password?.length ?? 0;
    console.error(
      `Set BOOTSTRAP_PASSWORD (min 10 characters, same as login). Current length: ${len}. Example: $env:BOOTSTRAP_PASSWORD = "..."`,
    );
    process.exit(1);
  }

  await syncPermissions();
  const user = await upsertUser(email, name, password);
  const organizationId = await ensureOrgAdmin({
    userId: user.id,
    name: organizationName,
    slug,
    modules: ALL_MODULES,
  });

  console.info(`Bootstrap complete: ${email} is admin of org "${organizationName}" (${slug}), id=${organizationId}`);
}

main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    if (/P1001|P1000|Can't reach database/i.test(message)) {
      console.error('Hint: use Supabase Session pooler (?schema=public), not db.*.supabase.co from Windows.');
    }
    if (/does not exist|P2021/i.test(message)) {
      console.error('Hint: run pnpm --filter @qrew/api db:migrate against this DATABASE_URL first.');
    }
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());