import { PrismaClient } from '../../infrastructure/prisma-client.js';
import { ROLE_TEMPLATES } from '@qrew/types';
import { newId } from '../../common/ids.js';
import { MODULE_CATALOG } from '../entitlements/module-catalog.js';

const syncedRoleOrgs = new Set<string>();

/** Create missing seed roles (e.g. Account Manager) on existing organizations. */
export async function ensureOrganizationRoleTemplates(
  prisma: PrismaClient,
  organizationId?: string,
) {
  const permissionKeys = [...new Set(ROLE_TEMPLATES.flatMap((role) => [...role.permissions]))];
  await prisma.permission.createMany({
    data: permissionKeys.map((key) => ({ key })),
    skipDuplicates: true,
  });
  const organizations = organizationId
    ? [{ id: organizationId }]
    : await prisma.organization.findMany({ select: { id: true } });
  for (const organization of organizations) {
    if (syncedRoleOrgs.has(organization.id)) {
      continue;
    }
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
      if (role.name !== template.name) {
        await prisma.role.update({
          where: { id: role.id },
          data: { name: template.name },
        });
      }
      await prisma.rolePermission.createMany({
        data: template.permissions.map((permissionKey) => ({
          roleId: role.id,
          permissionKey,
        })),
        skipDuplicates: true,
      });
    }
    syncedRoleOrgs.add(organization.id);
  }
}

export async function provisionOrganization(
  prisma: PrismaClient,
  input: {
    name: string;
    slug: string;
    createdBy?: string | null;
    enabledModules?: string[];
  },
) {
  const organizationId = newId();
  const permissionKeys = [...new Set(ROLE_TEMPLATES.flatMap((role) => [...role.permissions]))];

  await prisma.$transaction(async (tx) => {
    await tx.organization.create({
      data: {
        id: organizationId,
        name: input.name,
        slug: input.slug,
        createdBy: input.createdBy ?? null,
        updatedBy: input.createdBy ?? null,
      },
    });

    await tx.permission.createMany({
      data: permissionKeys.map((key) => ({ key })),
      skipDuplicates: true,
    });

    for (const template of ROLE_TEMPLATES) {
      const roleId = newId();
      await tx.role.create({
        data: {
          id: roleId,
          organizationId,
          key: template.key,
          name: template.name,
          createdBy: input.createdBy ?? null,
          updatedBy: input.createdBy ?? null,
        },
      });
      await tx.rolePermission.createMany({
        data: template.permissions.map((permissionKey) => ({
          roleId,
          permissionKey,
        })),
      });
    }

    await tx.organizationModule.createMany({
      data: MODULE_CATALOG.map((module) => ({
        organizationId,
        moduleKey: module.key,
        enabled:
          module.alwaysOn ||
          Boolean(input.enabledModules?.includes(module.key)),
      })),
    });
  }, {
    maxWait: 15_000,
    timeout: 60_000,
  });

  return organizationId;
}
