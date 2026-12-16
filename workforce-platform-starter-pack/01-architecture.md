# Architecture

## Style
Use a **Modular Monolith** with explicit module boundaries. Do not start with microservices.

## Monorepo
```text
apps/
  web/       React application
  api/       NestJS API
  worker/    BullMQ workers
packages/
  ui/
  types/
  validation/
  api-client/
  config/
  eslint-config/
  tsconfig/
docs/
infrastructure/
```

## Backend module shape
```text
modules/<module>/
  domain/
    entities/
    value-objects/
    events/
    services/
  application/
    commands/
    queries/
    dto/
  infrastructure/
    repositories/
    adapters/
  presentation/
    controllers/
  <module>.module.ts
```

Use DDD concepts pragmatically. Avoid ceremony without business value.

## Request pipeline
Authentication → Tenant Resolution → Module Entitlement → Feature Entitlement → RBAC Permission → Validation → Application Service → Repository.

## Cross-module communication
Optional modules must not be called directly from another optional module when that creates a hard dependency. Prefer domain/application events.

Example:
```text
Recruiting emits CandidateHired
       ↓
Event Bus
       ↓
Talent listener (only registered/effective when Talent enabled)
       ↓
Create Talent Profile
```

Recruiting must not require `TalentService` to complete hiring.

## Synchronous vs asynchronous
Use synchronous calls inside a module for normal transactional operations. Use events for decoupled cross-module reactions. Use BullMQ for slow/retriable work: resume parsing, bulk matching, imports, exports, notifications, webhooks and AI analysis.

## Frontend
React routes and navigation are module-aware. Hiding UI is not authorization; API enforcement remains mandatory.

Suggested:
- React Router
- TanStack Query
- React Hook Form + Zod
- Tailwind + shadcn/ui restyled to Pulse tokens (`07-ui-ux.md`)
- Zustand only for client state that is not server state

Light and dark themes are mandatory. Tokens live in `packages/ui`. Feature modules must not introduce a separate look.

## API
REST `/api/v1`, OpenAPI documented. Consistent error envelope, pagination, filtering and idempotency where needed.

## Storage
PostgreSQL is system of record. Redis is cache/queue infrastructure, never authoritative business storage. Documents use object storage with metadata in PostgreSQL and signed URLs.

## Search
Phase 1: PostgreSQL indexed search/full-text where useful.
Later: pgvector for semantic talent/job search.

## Events
Initial in-process application event bus + durable BullMQ jobs where delivery guarantees matter. Do not introduce Kafka initially.
