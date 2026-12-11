import { handleDomainEvent, type AutomationDeps, type AutomationEvent } from '@qrew/automation';
import type { DomainEventJob } from '@qrew/types';

/** Runs the event-driven automations for one persisted domain event. */
export async function processDomainEventJob(deps: AutomationDeps, payload: DomainEventJob): Promise<void> {
  const event: AutomationEvent = {
    organizationId: payload.organizationId,
    actorUserId: payload.actorUserId ?? null,
    name: payload.name,
    resourceType: payload.resourceType,
    resourceId: payload.resourceId,
  };
  await handleDomainEvent(deps, event);
}
