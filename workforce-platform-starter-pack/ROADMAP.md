# Roadmap

## Milestone 0 — Product/engineering setup
- ADRs accepted
- coding/testing conventions
- local developer environment
- CI baseline

## Milestone 1 — Foundation
- Turborepo monorepo
- React/Vite web
- NestJS API
- worker app
- PostgreSQL/Prisma
- Redis/BullMQ
- Docker
- authentication
- organizations/memberships
- tenant context and isolation tests
- RBAC
- modules/features/entitlements
- audit log
- base UI/navigation
- error handling/logging
- test harness

**Exit:** two tenants can use the system with provable isolation; a module can be enabled for one and disabled for another.

## Milestone 2 — Recruiting foundation
- Candidate CRUD/profile
- experience/education
- skills
- documents/resumes
- Job + requirements
- Submission
- configurable submission pipeline
- saved views/filtering

**Exit:** recruiter can create a job, create/import a candidate and move a submission through stages.

## Milestone 3 — Interviews & offers
- interview templates
- scheduling record
- scorecards/feedback
- offer
- placement
- CandidateHired event

## Milestone 4 — AI Recruiting
- AI Gateway
- provider adapters
- prompt registry/versioning
- usage/cost tracking
- resume parsing
- job requirement extraction
- candidate matching
- interview question generation
- interview summarization/evaluation

## Milestone 5 — CRM
- accounts/contacts/leads
- opportunities
- configurable pipeline
- activities/tasks
- forecast dashboard
- lead conversion

## Milestone 6 — Talent
- TalentProfile
- skills/skill matrix
- assessments
- certifications
- career development
- performance (feature gated)

## Milestone 7 — Staffing
- availability
- staffing requests
- allocations
- bench dashboard
- deterministic matching
- AI recommendations as separate feature

## Milestone 8 — Delivery
- projects/engagements
- teams
- milestones
- health/status
- allocations integration

## Milestone 9 — Timesheets & Finance
- timesheet workflow
- cost/billing rates
- margin
- revenue/cost forecast
- sensitive-field permissions

## Milestone 10 — Automation
- triggers
- conditions
- actions
- workflow execution history
- retries/idempotency

## Milestone 11 — Analytics
- recruiting, sales, talent, staffing, delivery dashboards
- export
- configurable reporting foundation

Do not automatically start the next milestone after implementation. Review architecture, migrations, tests and UX first.
