import { PrismaClient } from '../../infrastructure/prisma-client.js';
import { ROLE_TEMPLATES } from '@qrew/types';
import { newId } from '../../common/ids.js';
import { MODULE_CATALOG } from '../entitlements/module-catalog.js';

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
