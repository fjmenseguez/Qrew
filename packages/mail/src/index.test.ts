import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PermanentMailError, buildVerificationEmail, createMailer, type MailMessage } from './index.js';

const message: MailMessage = {
  to: 'ada@example.test',
  subject: 'Verify',
  text: 'https://app.example.test/verify-email?token=secret',
  html: '<p>verify</p>',
};

function fakeFetch(status: number) {
  const calls: Array<{ url: string; body: unknown }> = [];
  const impl = (async (url: string, init?: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init?.body)) });
    return new Response(null, { status });
  }) as typeof fetch;
  return { impl, calls };
}

describe('createMailer', () => {
  it('posts to Resend with the bearer key and the configured sender', async () => {
    const http = fakeFetch(200);
    const mailer = createMailer({
      provider: 'resend',
      from: 'Qrew <no-reply@qrew.test>',
      nodeEnv: 'production',
      resendApiKey: 're_test',
      fetchImpl: http.impl,
    });

    await mailer.send(message);

    expect(http.calls[0]?.url).toBe('https://api.resend.com/emails');
    expect(http.calls[0]?.body).toMatchObject({ from: 'Qrew <no-reply@qrew.test>', to: ['ada@example.test'] });
  });

  it('treats provider 5xx and 429 as retryable errors', async () => {
    for (const status of [429, 503]) {
      const mailer = createMailer({
        provider: 'webhook',
        from: 'Qrew',
        nodeEnv: 'production',
        webhookUrl: 'https://hooks.example.test/mail',
        fetchImpl: fakeFetch(status).impl,
      });
      const error = await mailer.send(message).catch((cause: unknown) => cause);
      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(PermanentMailError);
    }
  });

  it('treats provider 4xx rejections as permanent', async () => {
    const mailer = createMailer({
      provider: 'resend',
      from: 'Qrew',
      nodeEnv: 'production',
      resendApiKey: 're_test',
      fetchImpl: fakeFetch(422).impl,
    });

    await expect(mailer.send(message)).rejects.toBeInstanceOf(PermanentMailError);
  });

  it('fails permanently when a provider is selected without its configuration', async () => {
    const resend = createMailer({ provider: 'resend', from: 'Qrew', nodeEnv: 'production' });
    const webhook = createMailer({ provider: 'webhook', from: 'Qrew', nodeEnv: 'production' });

    await expect(resend.send(message)).rejects.toBeInstanceOf(PermanentMailError);
    await expect(webhook.send(message)).rejects.toBeInstanceOf(PermanentMailError);
  });

  it('console transport writes to a local outbox file and never in production', async () => {
    const outboxDir = await mkdtemp(join(tmpdir(), 'qrew-mail-test-'));
    const mailer = createMailer({ provider: 'console', from: 'Qrew', nodeEnv: 'development', outboxDir });

    await mailer.send(message);

    const [file] = await readdir(outboxDir);
    expect(file).toBeDefined();
    const content = await readFile(join(outboxDir, file!), 'utf8');
    expect(content).toContain('token=secret');

    const production = createMailer({ provider: 'console', from: 'Qrew', nodeEnv: 'production', outboxDir });
    await expect(production.send(message)).rejects.toBeInstanceOf(PermanentMailError);
  });
});

describe('templates', () => {
  it('escapes user-provided values in HTML bodies', () => {
    const built = buildVerificationEmail({
      to: 'x@example.test',
      name: '<img src=x onerror=alert(1)>',
      verifyUrl: 'https://app.example.test/verify?token=a"b',
    });

    expect(built.html).not.toContain('<img');
    expect(built.html).toContain('&lt;img');
    expect(built.html).toContain('token=a&quot;b');
  });
});
