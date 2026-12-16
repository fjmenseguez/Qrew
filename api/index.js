/**
 * Vercel serverless entry — no top-level workspace imports (file tracing / cold start).
 * Nest bootstrap lives in api/_bundle/handler.mjs (built from apps/api/src/vercel-handler.ts).
 */
export default async function handler(req, res) {
  try {
    const mod = await import('./_bundle/handler.mjs');
    return mod.default(req, res);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const stack = error instanceof Error ? error.stack : undefined;
    console.error('[api] failed to load handler.mjs', message, stack);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          error: {
            code: 'HANDLER_LOAD_FAILED',
            message,
            stack,
          },
        }),
      );
    }
  }
}