import type { PrismaClient } from '@qrew/database';
import { FEATURE_KEYS } from '@qrew/types';
import { v7 as uuidv7 } from 'uuid';

/**
 * Shared workflow engine. Used by the API for manual runs and by the worker
 * for event-driven runs. Business modules never call it directly; they emit
 * domain events.
 */

export type TriggerType = 'ENTITY_CREATED' | 'ENTITY_UPDATED' | 'STATUS_CHANGED' | 'DATE_REACHED' | 'MANUAL';

export const EVENT_TRIGGER_MAP: Record<string, { type: TriggerType; entity: string }> = {
  ProjectCreated: { type: 'ENTITY_CREATED', entity: 'delivery_project' },
  ProjectStatusChanged: { type: 'STATUS_CHANGED', entity: 'delivery_project' },
  ProjectHealthChanged: { type: 'ENTITY_UPDATED', entity: 'delivery_health' },
  MilestoneDue: { type: 'DATE_REACHED', entity: 'delivery_milestone' },
  TimesheetSubmitted: { type: 'STATUS_CHANGED', entity: 'timesheet' },
  TimesheetApproved: { type: 'STATUS_CHANGED', entity: 'timesheet' },
  TimesheetRejected: { type: 'STATUS_CHANGED', entity: 'timesheet' },
  StaffingRequestCreated: { type: 'ENTITY_CREATED', entity: 'staffing_request' },
  AllocationCreated: { type: 'ENTITY_CREATED', entity: 'allocation' },
};

const PROJECT_STATUSES = ['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED'] as const;

export interface AutomationEvent {
  organizationId: string;
  actorUserId: string | null;
  name: string;
  resourceType: string;
  resourceId: string;
}

export type ExecutionStatus = 'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'FAILED';

/** Execution fields callers rely on; the persisted row may carry more columns. */
export interface AutomationExecutionSummary {
  id: string;
  organizationId: string;
  workflowId: string;
  idempotencyKey: string;
  status: ExecutionStatus;
  error: string | null;
  attempt: number;
  createdAt: Date;
}

export interface WorkflowRow {
  id: string;
  organizationId: string;
  version: number;
  triggerType: string;
  triggerEntity: string;
  conditions: unknown;
  actions: unknown;
}

export interface AutomationDeps {
  prisma: PrismaClient;
  /** Records WorkflowExecuted / WorkflowFailed outcomes (audit + optional fan-out). */
  emit: (event: AutomationEvent) => Promise<void>;
  warn?: (message: string, meta: Record<string, unknown>) => void;
}

export interface ExecuteInput {
  workflow: WorkflowRow;
  event: AutomationEvent;
  features: string[];
}

/**
 * Executes one workflow for one event. Idempotent per
 * workflow id + version + event name + resource id:
 * - a finished execution is returned unchanged;
 * - an interrupted execution (still RUNNING after a crash) is claimed and re-run.
 * Action failures are recorded as FAILED executions; infrastructure errors are
 * thrown so the caller's queue can retry.
 */
export async function executeWorkflow(
  deps: AutomationDeps,
  input: ExecuteInput,
): Promise<AutomationExecutionSummary | null> {
  const { prisma } = deps;
  const { workflow, event, features } = input;

  if (workflow.organizationId !== event.organizationId) {
    // Tenant boundary: a workflow must never run on another organization's event.
    throw new Error('Workflow and event belong to different organizations.');
  }

  const idempotencyKey = `${workflow.id}:${workflow.version}:${event.name}:${event.resourceId}`;
  const existing = await prisma.automationExecution.findUnique({ where: { idempotencyKey } });
  if (existing && (existing.status === 'SUCCEEDED' || existing.status === 'FAILED')) {
    return existing;
  }
  if (!matchesConditions(workflow.conditions, event)) {
    return null;
  }

  const execution = existing
    ? await claimInterrupted(prisma, existing)
    : await prisma.automationExecution.create({
        data: {
          id: uuidv7(),
          organizationId: workflow.organizationId,
          workflowId: workflow.id,
          idempotencyKey,
          status: 'RUNNING',
          triggerPayload: {
            name: event.name,
            resourceType: event.resourceType,
            resourceId: event.resourceId,
          },
        },
      });
  if (!execution) {
    // Another attempt claimed this execution first.
    return null;
  }

  let failure: string | null = null;
  const actions = normalizeActions(workflow.actions);
  for (const [index, action] of actions.entries()) {
    const startedAt = new Date();
    const actionType = String(action.type ?? '');
    try {
      await runAction(prisma, workflow.organizationId, workflow.id, action, features);
    } catch (error) {
      failure = errorMessage(error, 'Action failed.');
      await recordStep(prisma, execution.id, index, actionType, 'FAILED', startedAt, failure);
      break;
    }
    await recordStep(prisma, execution.id, index, actionType, 'SUCCEEDED', startedAt, null);
  }

  if (failure !== null) {
    const failed = await prisma.automationExecution.update({
      where: { id: execution.id },
      data: { status: 'FAILED', error: failure },
    });
    await safeEmit(deps, {
      organizationId: workflow.organizationId,
      actorUserId: event.actorUserId,
      name: 'WorkflowFailed',
      resourceType: 'automation_execution',
      resourceId: failed.id,
    });
    return failed;
  }

  const done = await prisma.automationExecution.update({
    where: { id: execution.id },
    data: { status: 'SUCCEEDED', error: null },
  });
  await safeEmit(deps, {
    organizationId: workflow.organizationId,
    actorUserId: event.actorUserId,
    name: 'WorkflowExecuted',
    resourceType: 'automation_execution',
    resourceId: done.id,
  });
  return done;
}

/** Runs every enabled workflow of the event's organization that listens to the event. */
export async function handleDomainEvent(deps: AutomationDeps, event: AutomationEvent) {
  if (event.name.startsWith('Workflow')) {
    return;
  }
  const mapped = EVENT_TRIGGER_MAP[event.name];
  if (!mapped) {
    return;
  }
  const workflows = await deps.prisma.automationWorkflow.findMany({
    where: {
      organizationId: event.organizationId,
      deletedAt: null,
      enabled: true,
      triggerType: mapped.type,
      triggerEntity: mapped.entity,
    },
  });

  let failed = 0;
  for (const workflow of workflows) {
    try {
      await executeWorkflow(deps, { workflow, event, features: [] });
    } catch (error) {
      failed += 1;
      deps.warn?.('workflow execution error', {
        eventName: event.name,
        message: errorMessage(error, 'unknown'),
      });
    }
  }
  if (failed > 0) {
    // Surface the failure so the queue retries; completed workflows are skipped on retry.
    throw new Error(`Automation failed for ${failed} workflow(s) on ${event.name}.`);
  }
}

export function matchesConditions(conditions: unknown, event: { name: string; resourceType: string }): boolean {
  const record = isRecord(conditions) ? conditions : {};
  const all = Array.isArray(record.all) ? record.all : [];
  if (all.length === 0) {
    return true;
  }
  return all.every((item) => {
    if (!isRecord(item)) {
      return false;
    }
    const actual = item.field === 'name' ? event.name : item.field === 'resourceType' ? event.resourceType : '';
    if (item.op === 'neq') {
      return actual !== item.value;
    }
    return actual === item.value;
  });
}

async function claimInterrupted(
  prisma: PrismaClient,
  existing: { id: string; status: ExecutionStatus; attempt: number },
): Promise<AutomationExecutionSummary | null> {
  const claimed = await prisma.automationExecution.updateMany({
    where: { id: existing.id, status: existing.status, attempt: existing.attempt },
    data: { status: 'RUNNING', attempt: { increment: 1 }, error: null },
  });
  if (claimed.count === 0) {
    return null;
  }
  await prisma.automationExecutionStep.deleteMany({ where: { executionId: existing.id } });
  return prisma.automationExecution.findUniqueOrThrow({ where: { id: existing.id } });
}

async function recordStep(
  prisma: PrismaClient,
  executionId: string,
  actionIndex: number,
  actionType: string,
  status: 'SUCCEEDED' | 'FAILED',
  startedAt: Date,
  error: string | null,
) {
  await prisma.automationExecutionStep.create({
    data: {
      id: uuidv7(),
      executionId,
      actionIndex,
      actionType,
      status,
      error,
      startedAt,
      finishedAt: new Date(),
    },
  });
}

async function runAction(
  prisma: PrismaClient,
  organizationId: string,
  workflowId: string,
  action: Record<string, unknown>,
  features: string[],
) {
  const type = String(action.type ?? '');
  if (type === 'notify' || type === 'create_task') {
    await prisma.automationNotification.create({
      data: {
        id: uuidv7(),
        organizationId,
        workflowId,
        title: String(action.title ?? 'Automation'),
        body: String(action.body ?? action.title ?? 'Workflow action'),
      },
    });
    return;
  }
  if (type === 'update_field') {
    const entity = String(action.entity ?? '');
    const id = String(action.id ?? '');
    const field = String(action.field ?? '');
    const value = String(action.value ?? '');
    if (entity === 'delivery_project' && field === 'status') {
      if (!(PROJECT_STATUSES as readonly string[]).includes(value)) {
        throw new Error('Invalid project status.');
      }
      await prisma.deliveryProject.updateMany({
        where: { id, organizationId, deletedAt: null },
        data: { status: value as (typeof PROJECT_STATUSES)[number] },
      });
      return;
    }
    throw new Error('Unsupported update_field target.');
  }
  if (type === 'webhook') {
    if (!features.includes(FEATURE_KEYS.AUTOMATION_WEBHOOKS)) {
      throw new Error(`Feature ${FEATURE_KEYS.AUTOMATION_WEBHOOKS} is not enabled for the organization.`);
    }
    throw new Error('Outbound webhook delivery is not configured in this release.');
  }
  throw new Error('Unknown action type.');
}

async function safeEmit(deps: AutomationDeps, event: AutomationEvent) {
  try {
    await deps.emit(event);
  } catch (error) {
    // The execution outcome is already persisted; a failed audit/fan-out must not undo it.
    deps.warn?.('workflow outcome emit failed', { eventName: event.name, message: errorMessage(error, 'unknown') });
  }
}

function normalizeActions(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}
