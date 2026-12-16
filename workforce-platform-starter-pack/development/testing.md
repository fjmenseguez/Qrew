# Testing Strategy

## Unit
Pure business rules, scoring, transitions, entitlement evaluation, permission rules.

## Integration
Prisma repositories, transactions, PostgreSQL constraints, queue adapters and selected external adapters with controlled test doubles.

## API
Authentication, validation, RBAC, module/feature enforcement, error contracts.

## E2E
Critical workflows:
1. create account/job
2. create candidate
3. create submission
4. move pipeline
5. interview + feedback
6. offer + hire
7. optional Talent consumer creates TalentProfile only when enabled

## Mandatory isolation
Every tenant-owned resource has cross-tenant access denial coverage.

## AI
Do not call paid live models in normal CI. Contract-test provider adapters and use deterministic fixtures for structured outputs. Maintain optional smoke tests outside standard CI.
