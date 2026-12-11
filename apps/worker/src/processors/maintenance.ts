import { handleDomainEvent, type AutomationDeps } from '@qrew/automation';
import type { PrismaClient } from '@qrew/database';

const DAY_MS = 86_400_000;
const SESSION_REVOKED_RETENTION_MS = 7 * DAY_MS;
const TOKEN_EXPIRED_RETENTION_MS = DAY_MS;
const ANALYTICS_EXPORT_RETENTION_MS = 90 * DAY_MS;

export interface CleanupResult {
  sessions: number;
  actionTokens: number;
  authStates: number;
  analyticsExports: number;
}

/**
 * Deletes data that is no longer usable. Idempotent: running twice deletes
 * nothing new. Records are removed only after their security relevance ends.
 */
export async function runCleanup(prisma: PrismaClient, now = new Date()): Promise<CleanupResult> {
  const revokedCutoff = new Date(now.getTime() - SESSION_REVOKED_RETENTION_MS);
  const tokenCutoff = new Date(now.getTime() - TOKEN_EXPIRED_RETENTION_MS);

  const [sessions, actionTokens, authStates, analyticsExports] = await Promise.all([
    prisma.session.deleteMany({
      where: { OR: [{ expiresAt: { lt: now } }, { revokedAt: { lt: revokedCutoff } }] },
    }),
    prisma.userActionToken.deleteMany({
      where: { OR: [{ expiresAt: { lt: tokenCutoff } }, { consumedAt: { lt: revokedCutoff } }] },
    }),
    prisma.authState.deleteMany({ where: { expiresAt: { lt: now } } }),
    prisma.analyticsExportJob.deleteMany({
      where: { createdAt: { lt: new Date(now.getTime() - ANALYTICS_EXPORT_RETENTION_MS) } },
    }),
  ]);

  return {
    sessions: sessions.count,
    actionTokens: actionTokens.count,
    authStates: authStates.count,
    analyticsExports: analyticsExports.count,
  };
}

export interface MilestoneScanResult {
  scanned: number;
  fired: number;
}

/**
 * Fires `MilestoneDue` once per overdue, not-yet-done milestone. The API emits
 * the event when a milestone is saved past due; this scan covers milestones whose
 * due date passed while nobody edited them. "Once" is enforced by the audit log:
 * an existing `MilestoneDue` entry for the milestone means it already fired.
 */
export async function scanDueMilestones(
  deps: AutomationDeps,
  now = new Date(),
  batchSize = 500,
): Promise<MilestoneScanResult> {
  const { prisma } = deps;
  const due = await prisma.deliveryMilestone.findMany({
    where: {
      dueDate: { lt: now },
      status: { not: 'DONE' },
      project: { deletedAt: null },
    },
    select: { id: true, project: { select: { organizationId: true } } },
    orderBy: { dueDate: 'asc' },
    take: batchSize,
  });

  let fired = 0;
  let failed = 0;
  for (const milestone of due) {
    const organizationId = milestone.project.organizationId;
    const alreadyFired = await prisma.auditLog.findFirst({
      where: { organizationId, action: 'MilestoneDue', resourceId: milestone.id },
      select: { id: true },
    });
    if (alreadyFired) {
      continue;
    }
    const event = {
      organizationId,
      actorUserId: null,
      name: 'MilestoneDue',
      resourceType: 'delivery_milestone',
      resourceId: milestone.id,
    };
    try {
      // Run automations first: if this fails, the milestone is retried on the next scan.
      await handleDomainEvent(deps, event);
      await deps.emit(event);
      fired += 1;
    } catch (error) {
      failed += 1;
      deps.warn?.('milestone due handling failed', {
        message: error instanceof Error ? error.message : 'unknown',
      });
    }
  }

  if (failed > 0) {
    throw new Error(`Milestone scan failed for ${failed} milestone(s).`);
  }
  return { scanned: due.length, fired };
}
