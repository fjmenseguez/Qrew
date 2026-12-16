# Multi-Tenancy

## Model
Shared application + shared PostgreSQL database with `organization_id` on every tenant-owned business record.

## Security invariant
No tenant-owned repository operation may execute without an explicit tenant context, except audited platform-admin operations.

## Tenant context
Resolved after authentication:
```ts
type TenantContext = {
  organizationId: string;
  userId: string;
  roles: string[];
  permissions: string[];
};
```

## Data conventions
Tenant-owned tables include:
- `organization_id`
- `created_at`, `created_by`
- `updated_at`, `updated_by`
- `deleted_at`, `deleted_by` where soft delete applies

Use UUID/UUIDv7 identifiers.

## Enforcement
1. API authentication identifies user.
2. Membership validates access to organization.
3. Tenant context is attached to request.
4. Repositories require `organizationId`.
5. Unique constraints include `organization_id` where uniqueness is tenant-scoped.
6. Background jobs carry and validate tenant identity.
7. Object-storage keys are tenant namespaced.
8. Cache keys are tenant namespaced.
9. Audit records include tenant identity.

## Tests
Every tenant-owned feature must include a cross-tenant negative test proving Tenant A cannot read/update/delete Tenant B data.

## Future
Architecture may later support dedicated databases for enterprise customers, but this is not an MVP requirement and must not leak into current domain code.
