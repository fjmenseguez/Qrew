import { loadEnv } from '@qrew/config';
import { PrismaClient } from '@qrew/database';
import { v7 as uuidv7 } from 'uuid';

// Populate process.env (DATABASE_URL) from the root .env before Prisma reads it.
loadEnv();

export const prisma = new PrismaClient();

export async function databaseAvailable() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

export async function createOrganization(label: string) {
  const id = uuidv7();
  await prisma.organization.create({
    data: { id, name: `Worker ${label}`, slug: `worker-${label}-${id.slice(0, 8)}` },
  });
  return id;
}

export async function createWorkflow(input: {
  organizationId: string;
  name: string;
  triggerType: 'ENTITY_CREATED' | 'DATE_REACHED';
  triggerEntity: string;
}) {
  return prisma.automationWorkflow.create({
    data: {
      id: uuidv7(),
      organizationId: input.organizationId,
      name: input.name,
      enabled: true,
      triggerType: input.triggerType,
      triggerEntity: input.triggerEntity,
      conditions: { all: [] },
      actions: [{ type: 'notify', title: input.name, body: 'Worker test' }],
    },
  });
}

export async function createProject(organizationId: string, name: string) {
  return prisma.deliveryProject.create({
    data: { id: uuidv7(), organizationId, name, status: 'ACTIVE' },
  });
}

export async function createMilestone(projectId: string, dueDate: Date, status: 'UPCOMING' | 'DONE' = 'UPCOMING') {
  return prisma.deliveryMilestone.create({
    data: { id: uuidv7(), projectId, name: 'Milestone', dueDate, status },
  });
}

export async function deleteOrganizations(ids: string[]) {
  if (ids.length > 0) {
    await prisma.organization.deleteMany({ where: { id: { in: ids } } });
  }
}
