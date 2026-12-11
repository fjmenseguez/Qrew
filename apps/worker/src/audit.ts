import type { PrismaClient } from '@qrew/database';
import { v7 as uuidv7 } from 'uuid';

export interface AuditableEvent {
  organizationId: string;
  actorUserId: string | null;
  name: string;
  resourceType: string;
  resourceId: string;
}

/** Writes the audit entry for a domain event produced inside the worker. */
export async function recordAudit(prisma: PrismaClient, event: AuditableEvent) {
  await prisma.auditLog.create({
    data: {
      id: uuidv7(),
      organizationId: event.organizationId,
      actorUserId: event.actorUserId,
      action: event.name,
      resourceType: event.resourceType,
      resourceId: event.resourceId,
      metadata: {},
    },
  });
}
