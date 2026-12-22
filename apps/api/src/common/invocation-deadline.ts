/** Vercel kills the function at maxDuration (60s). Stop earlier so the HTTP response can return. */
export function isServerlessInvocation(): boolean {
  return Boolean(
    process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME,
  );
}

export function invocationDeadlineMs(): number {
  // Leave ~8s to persist and return. Origin includes Nest bootstrap on the same invoke.
  const cap = isServerlessInvocation() ? 52_000 : 90_000;
  const started = Number(process.env.QREW_INVOKE_STARTED_MS);
  const origin = Number.isFinite(started) && started > 0 ? started : Date.now();
  return origin + cap;
}

export function hasWorkBudget(deadline: number, persistBufferMs = 6_000): boolean {
  return Date.now() + persistBufferMs < deadline;
}
