import { Inject, Injectable } from '@nestjs/common';
import { executeWorkflow } from '@qrew/automation';
import type {
  AutomationExecutionRecord,
  AutomationSnapshot,
  AutomationWorkflowListItem,
  AutomationWorkflowRecord,
} from '@qrew/types';
import { notFound, validationError } from '../../common/app.exception.js';
import { newId } from '../../common/ids.js';
import type { Prisma } from '../../infrastructure/prisma-client.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { DomainEventService } from '../events/domain-event.service.js';

const TRIGGERS = ['ENTITY_CREATED', 'ENTITY_UPDATED', 'STATUS_CHANGED', 'DATE_REACHED', 'MANUAL'] as const;
const MAX_ACTIONS = 8;
const ACTION_TYPES = ['notify', 'create_task', 'update_field', 'webhook'] as const;

/**
 * Workflow definitions and manual runs. Event-driven runs happen in the worker
 * (see `@qrew/automation` and `apps/worker`).
 */
@Injectable()
export class AutomationService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(DomainEventService) private readonly events: DomainEventService,
  ) {}

  async snapshot(organizationId: string): Promise<AutomationSnapshot> {
    const [workflowCount, enabledCount, succeededCount, failedCount] = await this.prisma.$transaction([
      this.prisma.automationWorkflow.count({ where: { organizationId, deletedAt: null } }),
      this.prisma.automationWorkflow.count({ where: { organizationId, deletedAt: null, enabled: true } }),
      this.prisma.automationExecution.count({ where: { organizationId, status: 'SUCCEEDED' } }),
      this.prisma.automationExecution.count({ where: { organizationId, status: 'FAILED' } }),
    ]);
    return { workflowCount, enabledCount, succeededCount, failedCount };
  }

  async list(organizationId: string): Promise<AutomationWorkflowListItem[]> {
    const rows = await this.prisma.automationWorkflow.findMany({
      where: { organizationId, deletedAt: null },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((row) => this.toList(row));
  }

  async get(organizationId: string, id: string): Promise<AutomationWorkflowRecord> {
    const row = await this.prisma.automationWorkflow.findFirst({
      where: { id, organizationId, deletedAt: null },
    });
    if (!row) {
      throw notFound('Workflow not found.');
    }
    return this.toRecord(row);
  }

  async create(organizationId: string, actorUserId: string, body: Record<string, unknown>) {
    const actions = this.parseActions(body.actions);
    const row = await this.prisma.automationWorkflow.create({
      data: {
        id: newId(),
        organizationId,
        name: this.requiredString(body.name, 'name'),
        enabled: body.enabled === undefined ? true : Boolean(body.enabled),
        triggerType: this.requireEnum(body.triggerType, TRIGGERS, 'triggerType'),
        triggerEntity: this.requiredString(body.triggerEntity, 'triggerEntity'),
        conditions: this.parseConditions(body.conditions),
        actions,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      },
    });
    return this.toRecord(row);
  }

  async update(organizationId: string, actorUserId: string, id: string, body: Record<string, unknown>) {
    const existing = await this.prisma.automationWorkflow.findFirst({
      where: { id, organizationId, deletedAt: null },
    });
    if (!existing) {
      throw notFound('Workflow not found.');
    }
    const row = await this.prisma.automationWorkflow.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: this.requiredString(body.name, 'name') } : {}),
        ...(body.enabled !== undefined ? { enabled: Boolean(body.enabled) } : {}),
        ...(body.triggerType !== undefined
          ? { triggerType: this.requireEnum(body.triggerType, TRIGGERS, 'triggerType') }
          : {}),
        ...(body.triggerEntity !== undefined
          ? { triggerEntity: this.requiredString(body.triggerEntity, 'triggerEntity') }
          : {}),
        ...(body.conditions !== undefined ? { conditions: this.parseConditions(body.conditions) } : {}),
        ...(body.actions !== undefined ? { actions: this.parseActions(body.actions) } : {}),
        version: existing.version + 1,
        updatedBy: actorUserId,
      },
    });
    return this.toRecord(row);
  }

  async listExecutions(organizationId: string): Promise<AutomationExecutionRecord[]> {
    const rows = await this.prisma.automationExecution.findMany({
      where: { organizationId },
      include: { workflow: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map((row) => ({
      id: row.id,
      workflowId: row.workflowId,
      workflowName: row.workflow.name,
      status: row.status,
      idempotencyKey: row.idempotencyKey,
      error: row.error,
      attempt: row.attempt,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async runManual(organizationId: string, actorUserId: string, id: string, features: string[]) {
    const workflow = await this.get(organizationId, id);
    if (workflow.triggerType !== 'MANUAL') {
      throw validationError('Only MANUAL workflows can be invoked directly.');
    }
    return executeWorkflow(
      {
        prisma: this.prisma,
        emit: (event) => this.events.emit(event),
      },
      {
        workflow: {
          id: workflow.id,
          organizationId,
          version: workflow.version,
          triggerType: workflow.triggerType,
          triggerEntity: workflow.triggerEntity,
          conditions: workflow.conditions,
          actions: workflow.actions,
        },
        event: {
          organizationId,
          actorUserId,
          name: 'ManualInvocation',
          resourceType: workflow.triggerEntity,
          resourceId: id,
        },
        features,
      },
    );
  }

  private parseConditions(value: unknown): Prisma.InputJsonObject {
    if (value == null || value === '') {
      return { all: [] };
    }
    if (typeof value !== 'object' || Array.isArray(value)) {
      throw validationError('conditions must be an object.');
    }
    return value as Prisma.InputJsonObject;
  }

  private parseActions(value: unknown): Prisma.InputJsonObject[] {
    if (!Array.isArray(value) || value.length === 0) {
      throw validationError('actions must be a non-empty array.');
    }
    if (value.length > MAX_ACTIONS) {
      throw validationError(`A workflow can have at most ${MAX_ACTIONS} actions.`);
    }
    return value.map((item) => {
      if (!item || typeof item !== 'object') {
        throw validationError('Each action must be an object.');
      }
      const action = item as Record<string, unknown>;
      const type = String(action.type ?? '');
      if (!ACTION_TYPES.includes(type as (typeof ACTION_TYPES)[number])) {
        throw validationError('Unknown action type.');
      }
      if (typeof action.url === 'string' || typeof action.secret === 'string' || typeof action.token === 'string') {
        throw validationError('Secrets and webhook URLs cannot be stored in plaintext.');
      }
      return action as Prisma.InputJsonObject;
    });
  }

  private toList(row: {
    id: string;
    name: string;
    enabled: boolean;
    triggerType: string;
    triggerEntity: string;
    version: number;
    updatedAt: Date;
  }): AutomationWorkflowListItem {
    return {
      id: row.id,
      name: row.name,
      enabled: row.enabled,
      triggerType: row.triggerType,
      triggerEntity: row.triggerEntity,
      version: row.version,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toRecord(row: {
    id: string;
    name: string;
    enabled: boolean;
    triggerType: string;
    triggerEntity: string;
    version: number;
    updatedAt: Date;
    conditions: unknown;
    actions: unknown;
  }): AutomationWorkflowRecord {
    return {
      ...this.toList(row),
      conditions: (row.conditions ?? { all: [] }) as Record<string, unknown>,
      actions: Array.isArray(row.actions) ? (row.actions as Array<Record<string, unknown>>) : [],
    };
  }

  private requireEnum<T extends readonly string[]>(value: unknown, allowed: T, field: string): T[number] {
    if (typeof value !== 'string' || !allowed.includes(value)) {
      throw validationError(`Invalid ${field}.`);
    }
    return value as T[number];
  }

  private requiredString(value: unknown, field: string) {
    const text = typeof value === 'string' ? value.trim() : '';
    if (!text) {
      throw validationError(`${field} is required.`);
    }
    return text;
  }
}
