/** Vercel kills the function at maxDuration (60s). Stop earlier so the HTTP response can return. */
export function invocationDeadlineMs(): number {
  const cap = process.env.VERCEL ? 38_000 : 90_000;
  const started = Number(process.env.QREW_INVOKE_STARTED_MS);
  const origin = Number.isFinite(started) && started > 0 ? started : Date.now();
  return origin + cap;
}

export function hasWorkBudget(deadline: number, persistBufferMs = 8_000): boolean {
  return Date.now() + persistBufferMs < deadline;
}
