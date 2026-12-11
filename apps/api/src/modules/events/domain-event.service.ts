import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { loadEnv, redisConnection } from '@qrew/config';
import { JOB_DOMAIN_EVENT, QUEUE_DOMAIN_EVENTS, type DomainEventJob } from '@qrew/types';
import { Queue } from 'bullmq';
import { newId } from '../../common/ids.js';
import { AuditService } from '../audit/audit.service.js';

type DomainEventInput = DomainEventJob & { actorUserId: string | null };
type DomainEventHandler = (event: DomainEventInput) => Promise<void>;

/**
 * Records domain events in the audit log and publishes them to the worker.
 * Workflow automation runs in the worker. `registerHandler` is reserved for
 * synchronous in-request reactions that must complete with the request
 * (e.g. creating a talent profile from a hire).
 */
@Injectable()
export class DomainEventService implements OnModuleDestroy {
  private readonly logger = new Logger(DomainEventService.name);
  private queue: Queue | null = null;
  private readonly handlers: DomainEventHandler[] = [];

  constructor(@Inject(AuditService) private readonly audit: AuditService) {
    try {
      const env = loadEnv();
      this.queue = new Queue(QUEUE_DOMAIN_EVENTS, {
        connection: {
          ...redisConnection(env.REDIS_URL),
          maxRetriesPerRequest: 1,
          lazyConnect: true,
          enableOfflineQueue: false,
        },
      });
    } catch (error) {
      this.logger.warn('domain event queue unavailable', {
        message: error instanceof Error ? error.message : 'unknown',
      });
    }
  }

  registerHandler(handler: DomainEventHandler) {
    this.handlers.push(handler);
  }

  async emit(input: DomainEventInput) {
    await this.audit.record({
      organizationId: input.organizationId,
      actorUserId: input.actorUserId,
      action: input.name,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
    });
    if (this.queue) {
      try {
        await this.queue.add(
          JOB_DOMAIN_EVENT,
          {
            organizationId: input.organizationId,
            actorUserId: input.actorUserId,
            name: input.name,
            resourceType: input.resourceType,
            resourceId: input.resourceId,
          } satisfies DomainEventJob,
          {
            jobId: `${input.name}:${input.resourceId}:${newId()}`,
            attempts: 5,
            backoff: { type: 'exponential', delay: 5_000 },
            removeOnComplete: 500,
            removeOnFail: 500,
          },
        );
      } catch (error) {
        this.logger.warn('domain event enqueue failed', {
          name: input.name,
          message: error instanceof Error ? error.message : 'unknown',
        });
      }
    }
    for (const handler of this.handlers) {
      try {
        await handler(input);
      } catch (error) {
        this.logger.warn('domain event handler failed', {
          name: input.name,
          message: error instanceof Error ? error.message : 'unknown',
        });
      }
    }
  }

  async onModuleDestroy() {
    await this.queue?.close();
  }
}
