import type { Mailer, MailMessage } from '@qrew/mail';

/**
 * Delivers one queued message. Errors propagate so BullMQ can retry transient
 * failures; `PermanentMailError` is translated by the worker wiring.
 */
export async function processEmailJob(mailer: Mailer, message: MailMessage): Promise<void> {
  await mailer.send(message);
}
