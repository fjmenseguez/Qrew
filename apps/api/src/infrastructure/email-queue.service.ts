import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { loadEnv, redisConnection } from '@qrew/config';
import { JOB_SEND_EMAIL, QUEUE_EMAIL } from '@qrew/types';
import {
  buildInvitationEmail,
  buildPasswordResetEmail,
  buildVerificationEmail,
  type MailMessage,
} from '@qrew/mail';
import { Queue } from 'bullmq';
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

  constructor() {
    try {
      const env = loadEnv();
      this.queue = new Queue(QUEUE_EMAIL, {
        connection: {
          ...redisConnection(env.REDIS_URL),
          maxRetriesPerRequest: 1,
          lazyConnect: true,
          enableOfflineQueue: false,
        },
      });
    } catch (error) {
      this.logger.warn('email queue unavailable', {
        message: error instanceof Error ? error.message : 'unknown',
      });
    }
  }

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
    if (!this.queue) {
      return false;
    }
    try {
      await this.queue.add(JOB_SEND_EMAIL, message, {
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

  async onModuleDestroy() {
    await this.queue?.close();
  }
}
