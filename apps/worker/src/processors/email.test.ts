import { describe, expect, it } from 'vitest';
import { PermanentMailError, type Mailer, type MailMessage } from '@qrew/mail';
import { processEmailJob } from './email.js';

const message: MailMessage = {
  to: 'ada@example.test',
  subject: 'Verify your Qrew email address',
  text: 'Verify: https://app.example.test/verify-email?token=abc',
  html: '<p>Verify</p>',
};

describe('processEmailJob', () => {
  it('delivers the queued message through the mailer', async () => {
    const delivered: MailMessage[] = [];
    const mailer: Mailer = {
      async send(item) {
        delivered.push(item);
      },
    };

    await processEmailJob(mailer, message);

    expect(delivered).toEqual([message]);
  });

  it('propagates transient delivery errors so BullMQ can retry the job', async () => {
    const mailer: Mailer = {
      async send() {
        throw new Error('Mail provider responded with 503.');
      },
    };

    await expect(processEmailJob(mailer, message)).rejects.toThrow('503');
  });

  it('propagates permanent errors unchanged for the worker to classify', async () => {
    const mailer: Mailer = {
      async send() {
        throw new PermanentMailError('rejected');
      },
    };

    await expect(processEmailJob(mailer, message)).rejects.toBeInstanceOf(PermanentMailError);
  });
});
