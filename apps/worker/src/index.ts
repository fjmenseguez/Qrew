import { loadEnv, redisConnection } from '@qrew/config';
import { PrismaClient } from '@qrew/database';
import { createMailer, PermanentMailError, type MailMessage } from '@qrew/mail';
import {
  JOB_DOMAIN_EVENT,
  JOB_HEARTBEAT,
  JOB_MAINTENANCE_CLEANUP,
  JOB_MILESTONE_SCAN,
  JOB_SEND_EMAIL,
  QUEUE_DOMAIN_EVENTS,
  QUEUE_EMAIL,
  QUEUE_HEALTH,
  QUEUE_MAINTENANCE,
  type DomainEventJob,
} from '@qrew/types';
import type { AutomationDeps } from '@qrew/automation';
import { Queue, UnrecoverableError, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { recordAudit } from './audit.js';
import { writeHeartbeat } from './heartbeat.js';
import { processDomainEventJob } from './processors/domain-event.js';
import { processEmailJob } from './processors/email.js';
import { runCleanup, scanDueMilestones } from './processors/maintenance.js';

const RETRY_MS = 5_000;
const MILESTONE_SCAN_EVERY_MS = 15 * 60_000;
const CLEANUP_CRON_UTC = '0 3 * * *';

const DEFAULT_JOB_OPTIONS = {
  attempts: 5,
  backoff: { type: 'exponential' as const, delay: 5_000 },
  removeOnComplete: 500,
  removeOnFail: 1_000,
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function start() {
  const env = loadEnv();
  const connection = {
    ...redisConnection(env.REDIS_URL),
    maxRetriesPerRequest: null,
    retryStrategy: () => RETRY_MS,
  };

  const redis = new Redis(connection);
  redis.on('error', (error) => {
    console.warn('redis unavailable', { message: error.message });
  });
  await redis.ping();

  const prisma = new PrismaClient();
  await prisma.$connect();

  const mailer = createMailer({
    provider: env.MAIL_PROVIDER,
    from: env.MAIL_FROM,
    nodeEnv: env.NODE_ENV,
    resendApiKey: env.RESEND_API_KEY || undefined,
    webhookUrl: env.MAIL_WEBHOOK_URL || undefined,
  });

  const automation: AutomationDeps = {
    prisma,
    emit: (event) => recordAudit(prisma, event),
    warn: (message, meta) => console.warn(message, meta),
  };

  const healthQueue = new Queue(QUEUE_HEALTH, { connection });
  const maintenanceQueue = new Queue(QUEUE_MAINTENANCE, { connection, defaultJobOptions: DEFAULT_JOB_OPTIONS });

  const healthWorker = new Worker(
    QUEUE_HEALTH,
    async (job) => {
      if (job.name === JOB_HEARTBEAT) {
        await writeHeartbeat(redis);
      }
    },
    { connection },
  );

  const domainEventsWorker = new Worker(
    QUEUE_DOMAIN_EVENTS,
    async (job) => {
      if (job.name !== JOB_DOMAIN_EVENT) {
        return;
      }
      await processDomainEventJob(automation, job.data as DomainEventJob);
    },
    { connection, concurrency: 5 },
  );

  const emailWorker = new Worker(
    QUEUE_EMAIL,
    async (job) => {
      if (job.name !== JOB_SEND_EMAIL) {
        return;
      }
      try {
        await processEmailJob(mailer, job.data as MailMessage);
      } catch (error) {
        if (error instanceof PermanentMailError) {
          // Misconfiguration or rejected recipient: retrying cannot succeed.
          throw new UnrecoverableError(error.message);
        }
        throw error;
      }
    },
    { connection, concurrency: 5 },
  );

  const maintenanceWorker = new Worker(
    QUEUE_MAINTENANCE,
    async (job) => {
      if (job.name === JOB_MILESTONE_SCAN) {
        const result = await scanDueMilestones(automation);
        console.info('milestone scan completed', result);
        return;
      }
      if (job.name === JOB_MAINTENANCE_CLEANUP) {
        const result = await runCleanup(prisma);
        console.info('maintenance cleanup completed', result);
      }
    },
    { connection, concurrency: 1 },
  );

  // Schedulers are upserted by stable id, so restarts never duplicate them.
  await maintenanceQueue.upsertJobScheduler(
    'milestone-scan',
    { every: MILESTONE_SCAN_EVERY_MS },
    { name: JOB_MILESTONE_SCAN, data: {}, opts: { removeOnComplete: 50, removeOnFail: 50 } },
  );
  await maintenanceQueue.upsertJobScheduler(
    'maintenance-cleanup',
    { pattern: CLEANUP_CRON_UTC, tz: 'UTC' },
    { name: JOB_MAINTENANCE_CLEANUP, data: {}, opts: { removeOnComplete: 50, removeOnFail: 50 } },
  );

  await healthQueue.add(
    JOB_HEARTBEAT,
    {},
    {
      repeat: { every: 10_000 },
      jobId: JOB_HEARTBEAT,
      removeOnComplete: 20,
      removeOnFail: 50,
    },
  );
  await writeHeartbeat(redis);

  const workers: Array<[string, Worker]> = [
    ['health', healthWorker],
    ['domain event', domainEventsWorker],
    ['email', emailWorker],
    ['maintenance', maintenanceWorker],
  ];
  for (const [label, worker] of workers) {
    worker.on('failed', (job, error) => {
      console.error(`${label} job failed`, {
        jobId: job?.id,
        name: job?.name,
        attemptsMade: job?.attemptsMade,
        error: error.message,
      });
    });
  }

  const shutdown = async () => {
    await Promise.all(workers.map(([, worker]) => worker.close()));
    await maintenanceQueue.close();
    await healthQueue.close();
    await prisma.$disconnect();
    redis.disconnect();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  console.info('qrew worker started', {
    queues: [QUEUE_HEALTH, QUEUE_DOMAIN_EVENTS, QUEUE_EMAIL, QUEUE_MAINTENANCE],
    mailProvider: env.MAIL_PROVIDER,
    env: env.NODE_ENV,
  });
}

async function main() {
  for (;;) {
    try {
      await start();
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error';
      console.warn('qrew worker waiting for dependencies', { message });
      await sleep(RETRY_MS);
    }
  }
}

void main();
