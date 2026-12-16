# Product Vision

## Mission
Build a modular SaaS platform for software companies, staffing agencies, recruiting firms and consultancies to manage the complete lifecycle from prospect and demand through candidate hiring, employee skills, staffing, project delivery and commercial performance.

## Product principles
1. **Modular by product design.** A tenant may buy CRM + Recruiting only, or Talent + Staffing, or the complete suite.
2. **Multi-tenant from day one.** Tenant isolation is a security boundary.
3. **AI-native, not AI-dependent.** Core workflows remain functional without AI. AI enhances parsing, matching, recommendations, summarization and automation.
4. **Configurable, not hard-coded.** Pipelines, roles, permissions, fields, templates and selected business terminology should be configurable.
5. **One person, connected lifecycle.** Candidate hiring can create a Talent Profile without duplicating unnecessary data.
6. **Consistent UX.** Record pages, timelines, tasks, documents, saved views and search follow common patterns.
7. **Incremental architecture.** Start as a modular monolith; extract services only when operational evidence justifies it.

## Target customers
- Recruiting / staffing agency: CRM + Recruiting + AI.
- Software factory: CRM + Recruiting + Talent + Staffing + Delivery + Finance.
- Consultancy: CRM + Talent + Staffing + Timesheets + Finance.
- Internal people organization: Talent + Skills + Performance.

## Core lifecycle
Lead → Account/Contact → Opportunity → Job/Staffing Demand → Candidate → Submission → Interview → Offer → Placement → Talent → Allocation → Project → Timesheet → Revenue/Margin.

## Success criteria
- A new tenant can be provisioned with a module/feature package without a code deployment.
- Optional modules can be disabled without breaking unrelated modules.
- All tenant-owned reads/writes enforce organization scope server-side.
- Business workflows are auditable.
- AI provider changes do not require changes in business modules.
