# Product Modularity & Entitlements

## Concepts
Do not conflate:
- **Module** — major product capability.
- **Feature** — optional capability within a module.
- **Entitlement** — what an organization is allowed to use, including limits.
- **Permission** — what a user is allowed to do.
- **Plan** — commercial packaging that grants entitlements.

## Modules
CORE is mandatory. Optional:
CRM, RECRUITING, TALENT, STAFFING, DELIVERY, TIMESHEETS, FINANCE, AUTOMATION, ANALYTICS, AI.

## Data model
- `module`
- `feature`
- `organization_module`
- `organization_feature`
- `plan`
- `plan_entitlement`
- `organization_entitlement`
- `usage_counter`

Features use stable keys such as:
- `recruiting.assessments`
- `recruiting.candidate_portal`
- `recruiting.ai_matching`
- `talent.skills`
- `talent.performance`
- `staffing.ai_recommendations`

## Evaluation
```text
Is user authenticated?
Is tenant active?
Is module enabled?
Is feature enabled (if required)?
Is usage limit available (if applicable)?
Does user have permission?
```

## Dependencies
Dependencies must be explicit metadata, not hidden imports. Example: `staffing.allocations` may require TALENT and DELIVERY. A module cannot silently assume another optional module exists.

## Runtime behavior
Disabled module:
- navigation omitted
- routes unavailable
- API returns a consistent entitlement error
- background handlers do not execute tenant-specific optional behavior
- data is retained unless explicitly deleted by an admin policy

## Plans
Plans grant entitlements but business code checks entitlements, not plan names. This supports custom enterprise contracts.
