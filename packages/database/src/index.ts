// Shared Prisma client for the API and the worker.
// The schema lives in apps/api/prisma; the generated client is written to
// packages/database/generated (outside src so tsc never tries to compile it).
// Re-exporting everything lets consumers name generated model/payload types
// through this package instead of a path inside node_modules.
export * from '../generated/prisma/index.js';
