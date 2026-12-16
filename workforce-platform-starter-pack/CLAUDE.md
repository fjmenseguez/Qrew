# AI Coding Agent Instructions

You are building a production-grade, multi-tenant, modular SaaS Workforce Platform.

## Non-negotiable architecture
- React + TypeScript + Vite frontend.
- Node.js + NestJS backend.
- PostgreSQL + Prisma.
- Redis + BullMQ for queues/background work.
- Turborepo monorepo.
- Modular Monolith. **Do not introduce microservices unless explicitly requested.**
- Tenant isolation is a security boundary.
- Optional modules must not create hidden hard dependencies on other optional modules.
- Cross-module reactions should use events where appropriate.
- AI access must go through the shared AI Gateway. Business modules must never import OpenAI/Anthropic/Gemini SDKs directly.
- Prefer explicit, maintainable code over speculative abstractions.
- UI follows `07-ui-ux.md`. Light theme matches Distillery Pulse. Dark theme uses the same component anatomy and CSS tokens — never a second visual language.
- Authentication is email/password **or** Google SSO **or** Microsoft/Entra SSO. Identity is global; organization access is membership.

## Product concepts
Distinguish Module, Feature, Entitlement, Permission and Plan.
Business code checks entitlements/permissions, not plan names.

## Do not introduce without explicit approval
- microservices
- Kafka
- Kubernetes
- event sourcing
- GraphQL
- database-per-module
- complex CQRS everywhere
- generic repository frameworks that hide Prisma without clear value

## Before implementing a milestone
Produce a short implementation plan covering:
1. requirements and acceptance criteria
2. schema/migrations
3. backend components/endpoints
4. frontend routes/components
5. tenant/security implications
6. module/feature entitlements
7. domain events and background jobs
8. tests
9. risks/assumptions

Then implement only the requested milestone. Stop when complete.

## Definition of Done
A feature is not done until it has:
- migration/schema changes when needed
- backend business logic
- validation
- tenant isolation
- entitlement checks where applicable
- RBAC checks
- API/OpenAPI
- frontend UX
- loading/empty/error states
- audit behavior where applicable
- unit/integration/E2E coverage appropriate to risk
- documentation updates

## Coding rules
- TypeScript strict mode.
- Avoid `any` unless justified in code comment.
- Validate external input.
- Use structured errors and logs.
- Never log secrets or full sensitive documents.
- Use UUID/UUIDv7 identifiers.
- Soft-delete major business records where specified.
- Paginate collection endpoints.
- Avoid N+1 queries.
- Keep transactions short.
- Make background jobs idempotent/retriable.
- All tenant cache/storage/job keys must carry tenant context.

## Mandatory security test
For every tenant-owned resource, include a negative test demonstrating a user from Organization A cannot access Organization B's record even if they know its ID.
