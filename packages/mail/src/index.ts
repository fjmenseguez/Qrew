import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export type MailProvider = 'console' | 'resend' | 'webhook';

export interface MailerOptions {
  provider: MailProvider;
  from: string;
  nodeEnv: 'development' | 'test' | 'production';
  resendApiKey?: string;
  webhookUrl?: string;
  /** Directory where the console transport writes messages (development only). */
  outboxDir?: string;
  fetchImpl?: typeof fetch;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/**
 * Thrown for delivery failures that retrying cannot fix (misconfiguration,
 * rejected recipient). The worker maps these to unrecoverable job failures.
 */
export class PermanentMailError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermanentMailError';
  }
}

export function createMailer(options: MailerOptions): Mailer {
  const fetchImpl = options.fetchImpl ?? fetch;

  return {
    async send(message) {
      if (options.provider === 'resend') {
        if (!options.resendApiKey) {
          throw new PermanentMailError('MAIL_PROVIDER=resend requires RESEND_API_KEY.');
        }
        await postJson(fetchImpl, 'https://api.resend.com/emails', options.resendApiKey, {
          from: options.from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          html: message.html,
        });
        return;
      }

      if (options.provider === 'webhook') {
        if (!options.webhookUrl) {
          throw new PermanentMailError('MAIL_PROVIDER=webhook requires MAIL_WEBHOOK_URL.');
        }
        await postJson(fetchImpl, options.webhookUrl, undefined, { from: options.from, ...message });
        return;
      }

      // console transport: local development only. Message bodies contain
      // one-time links, so they go to a local outbox file, never to logs.
      if (options.nodeEnv === 'production') {
        throw new PermanentMailError('MAIL_PROVIDER=console is not allowed in production.');
      }
      const dir = options.outboxDir ?? join(tmpdir(), 'qrew-mail-outbox');
      await mkdir(dir, { recursive: true });
      const file = join(dir, `${Date.now()}-${randomUUID()}.txt`);
      await writeFile(
        file,
        `From: ${options.from}\nTo: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n`,
        'utf8',
      );
    },
  };
}

async function postJson(
  fetchImpl: typeof fetch,
  url: string,
  bearer: string | undefined,
  body: unknown,
): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (bearer) {
    headers.Authorization = `Bearer ${bearer}`;
  }
  // Network errors are thrown as-is so BullMQ retries them.
  const response = await fetchImpl(url, { method: 'POST', headers, body: JSON.stringify(body) });
  if (response.ok) {
    return;
  }
  const retryable = response.status === 429 || response.status >= 500;
  if (retryable) {
    throw new Error(`Mail provider responded with ${response.status}.`);
  }
  throw new PermanentMailError(`Mail provider rejected the message (${response.status}).`);
}

export function buildVerificationEmail(input: { to: string; name: string; verifyUrl: string }): MailMessage {
  const name = input.name || 'there';
  return {
    to: input.to,
    subject: 'Verify your Qrew email address',
    text: `Hi ${name},\n\nVerify your email address to complete your Qrew setup:\n${input.verifyUrl}\n\nThis link expires in 24 hours.`,
    html: `<p>Hi ${escapeHtml(name)},</p><p>Verify your email address to complete your Qrew setup:</p><p><a href="${escapeHtml(input.verifyUrl)}">Verify email</a></p><p>This link expires in 24 hours.</p>`,
  };
}

export function buildPasswordResetEmail(input: { to: string; name: string; resetUrl: string }): MailMessage {
  const name = input.name || 'there';
  return {
    to: input.to,
    subject: 'Reset your Qrew password',
    text: `Hi ${name},\n\nWe received a request to reset your Qrew password. Use this link within 1 hour:\n${input.resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
    html: `<p>Hi ${escapeHtml(name)},</p><p>We received a request to reset your Qrew password. Use this link within 1 hour:</p><p><a href="${escapeHtml(input.resetUrl)}">Reset password</a></p><p>If you did not request this, you can safely ignore this email.</p>`,
  };
}

export function buildInvitationEmail(input: {
  to: string;
  organizationName: string;
  roleName: string;
  acceptUrl: string;
}): MailMessage {
  return {
    to: input.to,
    subject: `You've been invited to join ${input.organizationName} on Qrew`,
    text: `You've been invited to join ${input.organizationName} on Qrew as ${input.roleName}.\n\nAccept your invitation:\n${input.acceptUrl}\n\nThis invitation expires in 7 days.`,
    html: `<p>You've been invited to join <strong>${escapeHtml(input.organizationName)}</strong> on Qrew as ${escapeHtml(input.roleName)}.</p><p><a href="${escapeHtml(input.acceptUrl)}">Accept invitation</a></p><p>This invitation expires in 7 days.</p>`,
  };
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
