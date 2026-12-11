import { afterAll, describe, expect, it } from 'vitest';
import type { AutomationDeps } from '@qrew/automation';
import { randomUUID } from 'node:crypto';
import { v7 as uuidv7 } from 'uuid';
import {
  createMilestone,
  createOrganization,
  createProject,
  createWorkflow,
  databaseAvailable,
  deleteOrganizations,
  prisma,
} from '../__tests__/fixtures.js';
import { recordAudit } from '../audit.js';
import { runCleanup, scanDueMilestones } from './maintenance.js';

const DAY = 86_400_000;
const deps: AutomationDeps = {
  prisma,
  emit: (event) => recordAudit(prisma, event),
};

describe.skipIf(!(await databaseAvailable()))('worker maintenance jobs', () => {
  const orgIds: string[] = [];
  const userIds: string[] = [];

  afterAll(async () => {
    await deleteOrganizations(orgIds);
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  });

  it('fires MilestoneDue once per overdue milestone and only inside its own organization', async () => {
    const orgA = await createOrganization('milestone-a');
    const orgB = await createOrganization('milestone-b');
    orgIds.push(orgA, orgB);
    const workflowA = await createWorkflow({
      organizationId: orgA,
      name: 'A milestone overdue',
      triggerType: 'DATE_REACHED',
      triggerEntity: 'delivery_milestone',
    });
    const workflowB = await createWorkflow({
      organizationId: orgB,
      name: 'B milestone overdue',
      triggerType: 'DATE_REACHED',
      triggerEntity: 'delivery_milestone',
    });
    const projectA = await createProject(orgA, 'A project');
    const projectB = await createProject(orgB, 'B project');
    const overdueA = await createMilestone(projectA.id, new Date(Date.now() - DAY));
    const overdueB = await createMilestone(projectB.id, new Date(Date.now() - DAY));
    const doneA = await createMilestone(projectA.id, new Date(Date.now() - DAY), 'DONE');
    const futureA = await createMilestone(projectA.id, new Date(Date.now() + 30 * DAY));

    // Large batch so unrelated milestones from other data sets cannot hide ours.
    await scanDueMilestones(deps, new Date(), 10_000);
    await scanDueMilestones(deps, new Date(), 10_000);

    const executionsA = await prisma.automationExecution.findMany({ where: { workflowId: workflowA.id } });
    const executionsB = await prisma.automationExecution.findMany({ where: { workflowId: workflowB.id } });
    const resourcesA = executionsA.map((row) => (row.triggerPayload as { resourceId: string }).resourceId);
    const resourcesB = executionsB.map((row) => (row.triggerPayload as { resourceId: string }).resourceId);

    // Once per milestone, even after a second scan.
    expect(resourcesA.filter((id) => id === overdueA.id)).toHaveLength(1);
    expect(resourcesB.filter((id) => id === overdueB.id)).toHaveLength(1);
    // Tenant isolation: A's workflow never receives B's milestone and vice versa.
    expect(resourcesA).not.toContain(overdueB.id);
    expect(resourcesB).not.toContain(overdueA.id);
    // Done and future milestones never fire.
    expect(resourcesA).not.toContain(doneA.id);
    expect(resourcesA).not.toContain(futureA.id);

    const audits = await prisma.auditLog.count({
      where: { organizationId: orgA, action: 'MilestoneDue', resourceId: overdueA.id },
    });
    expect(audits).toBe(1);
  });

  it('cleanup removes only expired or revoked credentials and is idempotent', async () => {
    const org = await createOrganization('cleanup');
    orgIds.push(org);
    const userId = uuidv7();
    userIds.push(userId);
    await prisma.user.create({
      data: { id: userId, email: `cleanup-${userId}@worker.test`, name: 'Cleanup', status: 'ACTIVE' },
    });

    const now = new Date();
    const expiredSession = await prisma.session.create({
      data: {
        id: uuidv7(),
        userId,
        organizationId: org,
        tokenHash: randomUUID(),
        expiresAt: new Date(now.getTime() - DAY),
      },
    });
    const revokedSession = await prisma.session.create({
      data: {
        id: uuidv7(),
        userId,
        organizationId: org,
        tokenHash: randomUUID(),
        expiresAt: new Date(now.getTime() + 7 * DAY),
        revokedAt: new Date(now.getTime() - 10 * DAY),
      },
    });
    const activeSession = await prisma.session.create({
      data: {
        id: uuidv7(),
        userId,
        organizationId: org,
        tokenHash: randomUUID(),
        expiresAt: new Date(now.getTime() + 7 * DAY),
      },
    });
    const expiredToken = await prisma.userActionToken.create({
      data: {
        id: uuidv7(),
        userId,
        type: 'PASSWORD_RESET',
        tokenHash: randomUUID(),
        expiresAt: new Date(now.getTime() - 2 * DAY),
      },
    });
    const pendingToken = await prisma.userActionToken.create({
      data: {
        id: uuidv7(),
        userId,
        type: 'EMAIL_VERIFY',
        tokenHash: randomUUID(),
        expiresAt: new Date(now.getTime() + DAY),
      },
    });
    const expiredState = await prisma.authState.create({
      data: {
        id: randomUUID(),
        provider: 'google',
        codeVerifier: 'verifier',
        expiresAt: new Date(now.getTime() - DAY),
      },
    });
    const liveState = await prisma.authState.create({
      data: {
        id: randomUUID(),
        provider: 'google',
        codeVerifier: 'verifier',
        expiresAt: new Date(now.getTime() + DAY),
      },
    });

    await runCleanup(prisma, now);
    const second = await runCleanup(prisma, now);
    expect(second.sessions).toBe(0);

    const remainingSessions = await prisma.session.findMany({
      where: { id: { in: [expiredSession.id, revokedSession.id, activeSession.id] } },
      select: { id: true },
    });
    expect(remainingSessions.map((row) => row.id)).toEqual([activeSession.id]);

    const remainingTokens = await prisma.userActionToken.findMany({
      where: { id: { in: [expiredToken.id, pendingToken.id] } },
      select: { id: true },
    });
    expect(remainingTokens.map((row) => row.id)).toEqual([pendingToken.id]);

    const remainingStates = await prisma.authState.findMany({
      where: { id: { in: [expiredState.id, liveState.id] } },
      select: { id: true },
    });
    expect(remainingStates.map((row) => row.id)).toEqual([liveState.id]);
  });
});
