# RBAC

## Entities
Role, Permission, RolePermission, UserRole (or MembershipRole).

## Permission format
`resource.action`, e.g.:
- `candidate.read`
- `candidate.create`
- `candidate.update`
- `candidate.delete`
- `job.close`
- `interview.evaluate`
- `finance.read`
- `finance.margin.read`
- `settings.roles.manage`

## Seed roles
Admin, Recruiter, Recruiting Manager, Sales, Sales Manager, Talent Manager, Staffing Manager, Delivery Manager, Finance, Executive.

Seed roles are templates; organizations can create custom roles.

## Rules
- Default deny.
- Backend enforcement is authoritative.
- Permissions do not override missing module/feature entitlements.
- Sensitive fields can require additional permissions (salary, cost rate, margin).
- Changes to roles/permissions are audited.
