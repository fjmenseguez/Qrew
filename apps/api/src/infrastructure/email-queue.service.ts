import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { redisOptionsOrNull } from './redis-options.js';
import { JOB_SEND_EMAIL, QUEUE_EMAIL } from '@qrew/types';
import {
  buildInvitationEmail,
  buildPasswordResetEmail,
  buildVerificationEmail,
  type MailMessage,
} from '@qrew/mail';
import { newId } from '../common/ids.js';

/**
 * Producer for outbound email. The worker performs delivery with retries.
 * Enqueueing is best-effort: a Redis outage is logged and does not fail the
 * user's request (verification and reset links can be requested again).
 */
@Injectable()
export class EmailQueueService implements OnModuleDestroy {
  private readonly logger = new Logger(EmailQueueService.name);
  private queue: Queue | null = null;
  private queueReady: Promise<Queue | null> | null = null;

  sendVerificationEmail(input: { to: string; name: string; verifyUrl: string }) {
    return this.enqueue(buildVerificationEmail(input));
  }

  sendPasswordResetEmail(input: { to: string; name: string; resetUrl: string }) {
    return this.enqueue(buildPasswordResetEmail(input));
  }

  sendInvitationEmail(input: { to: string; organizationName: string; roleName: string; acceptUrl: string }) {
    return this.enqueue(buildInvitationEmail(input));
  }

  async enqueue(message: MailMessage): Promise<boolean> {
    const queue = await this.getQueue();
    if (!queue) {
      return false;
    }
    try {
      await queue.add(JOB_SEND_EMAIL, message, {
        jobId: newId(),
        attempts: 5,
        backoff: { type: 'exponential', delay: 5_000 },
        removeOnComplete: 200,
        removeOnFail: 500,
      });
      return true;
    } catch (error) {
      this.logger.warn('email enqueue failed', {
        message: error instanceof Error ? error.message : 'unknown',
      });
      return false;
    }
  }

  private getQueue(): Promise<Queue | null> {
    if (!this.queueReady) {
      this.queueReady = this.openQueue();
    }
    return this.queueReady;
  }

  private async openQueue(): Promise<Queue | null> {
    const connection = redisOptionsOrNull();
    if (!connection) {
      return null;
    }
    try {
      const { Queue } = await import('bullmq');
      this.queue = new Queue(QUEUE_EMAIL, { connection });
      return this.queue;
    } catch (error) {
      this.logger.warn('email queue unavailable', {
        message: error instanceof Error ? error.message : 'unknown',
      });
      return null;
    }
  }

  async onModuleDestroy() {
    await this.queue?.close();
  }
}
