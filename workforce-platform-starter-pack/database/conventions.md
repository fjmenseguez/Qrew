# Database Conventions

PostgreSQL + Prisma.

## Naming
Database tables/columns: snake_case. Application models may use idiomatic TypeScript naming mapped explicitly.

## IDs
UUID/UUIDv7. Never expose sequential IDs.

## Tenant-owned base fields
`id`, `organization_id`, `created_at`, `created_by`, `updated_at`, `updated_by`; add `deleted_at`, `deleted_by` for soft-deletable entities.

## Indexes
Index tenant foreign keys and common filters. Composite indexes usually start with `organization_id` for tenant-scoped queries. Add indexes based on query evidence, not every field.

## Money
Never use floating point. Store amount using decimal/numeric plus ISO currency code.

## Time
Store timestamps in UTC; render in organization/user timezone. Business-local dates without time use DATE.

## JSONB
Use for configuration, metadata and low-query custom payloads. Do not hide core relational entities in JSONB.

## Migrations
Migrations are immutable after shared deployment. Data migrations must be explicit and reversible/operationally safe where feasible.
