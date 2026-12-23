/** Vercel kills the function at maxDuration (60s). Stop earlier so the HTTP response can return. */
export function isServerlessInvocation(): boolean {
  return Boolean(
    process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME,
  );
}

export function invocationDeadlineMs(): number {
  if (!isServerlessInvocation()) {
    return Date.now() + 90_000;
  }
  // Wall clock from the HTTP request, including Nest bootstrap on cold start.
  // Cap at 58s so a warm invoke still has ~50s of work; a 40s cold start still has ~18s.
  const started = Number(process.env.QREW_REQUEST_STARTED_MS ?? process.env.QREW_INVOKE_STARTED_MS);
  const origin = Number.isFinite(started) && started > 0 ? started : Date.now();
  return origin + 58_000;
}

export function hasWorkBudget(deadline: number, persistBufferMs = 4_000): boolean {
  return Date.now() + persistBufferMs < deadline;
}
