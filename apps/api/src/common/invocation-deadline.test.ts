import { afterEach, describe, expect, it } from 'vitest';
import {
  hasWorkBudget,
  invocationDeadlineMs,
  isServerlessInvocation,
} from './invocation-deadline.js';

describe('invocationDeadlineMs', () => {
  const original = { ...process.env };

  afterEach(() => {
    process.env.VERCEL = original.VERCEL;
    process.env.VERCEL_ENV = original.VERCEL_ENV;
    process.env.AWS_LAMBDA_FUNCTION_NAME = original.AWS_LAMBDA_FUNCTION_NAME;
    process.env.QREW_INVOKE_STARTED_MS = original.QREW_INVOKE_STARTED_MS;
    process.env.QREW_REQUEST_STARTED_MS = original.QREW_REQUEST_STARTED_MS;
    if (original.VERCEL === undefined) delete process.env.VERCEL;
    if (original.VERCEL_ENV === undefined) delete process.env.VERCEL_ENV;
    if (original.AWS_LAMBDA_FUNCTION_NAME === undefined) delete process.env.AWS_LAMBDA_FUNCTION_NAME;
    if (original.QREW_INVOKE_STARTED_MS === undefined) delete process.env.QREW_INVOKE_STARTED_MS;
    if (original.QREW_REQUEST_STARTED_MS === undefined) delete process.env.QREW_REQUEST_STARTED_MS;
  });

  it('treats Vercel as serverless even when VERCEL is the only flag', () => {
    process.env.VERCEL = '1';
    delete process.env.VERCEL_ENV;
    delete process.env.AWS_LAMBDA_FUNCTION_NAME;
    expect(isServerlessInvocation()).toBe(true);
    const started = Date.now();
    process.env.QREW_REQUEST_STARTED_MS = String(started);
    expect(invocationDeadlineMs()).toBe(started + 58_000);
  });

  it('leaves persist room so work stops well before the 60s platform kill', () => {
    expect(hasWorkBudget(Date.now() + 3_000)).toBe(false);
    expect(hasWorkBudget(Date.now() + 30_000)).toBe(true);
  });
});
