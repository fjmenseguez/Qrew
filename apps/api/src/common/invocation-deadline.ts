/** Vercel kills the function at maxDuration (60s). Stop earlier so the HTTP response can return. */
export function isServerlessInvocation(): boolean {
  return Boolean(
    process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME,
  );
}

export function invocationDeadlineMs(): number {
  const cap = isServerlessInvocation() ? 22_000 : 90_000;
  const started = Number(process.env.QREW_INVOKE_STARTED_MS);
  const origin = Number.isFinite(started) && started > 0 ? started : Date.now();
  return origin + cap;
}

export function hasWorkBudget(deadline: number, persistBufferMs = 12_000): boolean {
  return Date.now() + persistBufferMs < deadline;
}
