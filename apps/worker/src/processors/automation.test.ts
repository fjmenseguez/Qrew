import { afterAll, describe, expect, it } from 'vitest';
import { executeWorkflow, type AutomationDeps } from '@qrew/automation';
import { v7 as uuidv7 } from 'uuid';
import {
  createOrganization,
  createWorkflow,
  databaseAvailable,
  deleteOrganizations,
  prisma,
} from '../__tests__/fixtures.js';
import { processDomainEventJob } from './domain-event.js';
import { recordAudit } from '../audit.js';

const deps: AutomationDeps = {
  prisma,
  emit: (event) => recordAudit(prisma, event),
};

describe.skipIf(!(await databaseAvailable()))('worker automation execution', () => {
  const orgIds: string[] = [];

  afterAll(async () => {
    await deleteOrganizations(orgIds);
    await prisma.$disconnect();
  });

  it('runs only the owning organization workflows and is idempotent per event', async () => {
    const orgA = await createOrganization('auto-a');
    const orgB = await createOrganization('auto-b');
    orgIds.push(orgA, orgB);
    const workflowA = await createWorkflow({
      organizationId: orgA,
      name: 'A on project created',
      triggerType: 'ENTITY_CREATED',
      triggerEntity: 'delivery_project',
    });
    const workflowB = await createWorkflow({
      organizationId: orgB,
      name: 'B on project created',
      triggerType: 'ENTITY_CREATED',
      triggerEntity: 'delivery_project',
    });
    const projectId = uuidv7();
    const payload = {
      organizationId: orgA,
      actorUserId: null,
      name: 'ProjectCreated',
      resourceType: 'delivery_project',
      resourceId: projectId,
    };

    // Tenant boundary: org A's event is delivered; org B's workflow must not see it.
    await processDomainEventJob(deps, payload);
    // BullMQ may deliver the same job twice; the second run must change nothing.
    await processDomainEventJob(deps, payload);

    const executionsA = await prisma.automationExecution.findMany({ where: { workflowId: workflowA.id } });
    const executionsB = await prisma.automationExecution.findMany({ where: { workflowId: workflowB.id } });
    const notificationsA = await prisma.automationNotification.count({ where: { organizationId: orgA } });
    const notificationsB = await prisma.automationNotification.count({ where: { organizationId: orgB } });

    expect(executionsA).toHaveLength(1);
    expect(executionsA[0]?.status).toBe('SUCCEEDED');
    expect(executionsB).toHaveLength(0);
    expect(notificationsA).toBe(1);
    expect(notificationsB).toBe(0);
  });

  it('refuses to run a workflow against an event from another organization', async () => {
    const orgA = await createOrganization('mismatch-a');
    const orgB = await createOrganization('mismatch-b');
    orgIds.push(orgA, orgB);
    const workflowB = await createWorkflow({
      organizationId: orgB,
      name: 'B only',
      triggerType: 'ENTITY_CREATED',
      triggerEntity: 'delivery_project',
    });

    await expect(
      executeWorkflow(deps, {
        workflow: { ...workflowB },
        event: {
          organizationId: orgA,
          actorUserId: null,
          name: 'ProjectCreated',
          resourceType: 'delivery_project',
          resourceId: uuidv7(),
        },
        features: [],
      }),
    ).rejects.toThrow('different organizations');
  });

  it('completes an execution interrupted mid-run instead of leaving it RUNNING', async () => {
    const org = await createOrganization('resume');
    orgIds.push(org);
    const workflow = await createWorkflow({
      organizationId: org,
      name: 'Resume me',
      triggerType: 'ENTITY_CREATED',
      triggerEntity: 'delivery_project',
    });
    const resourceId = uuidv7();
    const idempotencyKey = `${workflow.id}:${workflow.version}:ProjectCreated:${resourceId}`;
    // Simulate a worker that crashed after marking the execution RUNNING.
    await prisma.automationExecution.create({
      data: {
        id: uuidv7(),
        organizationId: org,
        workflowId: workflow.id,
        idempotencyKey,
        status: 'RUNNING',
        triggerPayload: { name: 'ProjectCreated', resourceType: 'delivery_project', resourceId },
      },
    });

    await processDomainEventJob(deps, {
      organizationId: org,
      name: 'ProjectCreated',
      resourceType: 'delivery_project',
      resourceId,
    });

    const execution = await prisma.automationExecution.findUniqueOrThrow({ where: { idempotencyKey } });
    expect(execution.status).toBe('SUCCEEDED');
    expect(execution.attempt).toBe(2);
    const notifications = await prisma.automationNotification.count({
      where: { organizationId: org, workflowId: workflow.id },
    });
    expect(notifications).toBe(1);
  });
});
