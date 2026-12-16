# Core Module

Always enabled.

## Features
### Organization Management
Profile, branding, timezone, locale, default currency, date format, business settings. Future: custom domain/white label.

### Identity & Membership
Invitations, activation, memberships, user status, profile, sessions.

### RBAC
Custom roles and granular permissions.

### Module/Feature Entitlements
Admin UI and API to inspect effective entitlements. Commercial plan changes must resolve to entitlements.

### Activity Timeline
Generic timeline attached to supported records. Activities include actor, type, timestamp and structured metadata.

### Tasks
Assignee, creator, due date, priority, status and polymorphic related record.

### Documents
Metadata + object storage, signed URLs, type/size validation, future malware scanning.

### Notifications
In-app + email MVP; future Slack/Teams/push.

### Saved Views
Per user/shared views storing filters, sort and selected columns.

### Custom Fields
Definitions per entity; types: text, number, date, boolean, select, multi-select, URL, currency, user. Use hybrid/JSONB storage initially only after query requirements are defined.

### Audit
Immutable business audit for permissions, settings, sensitive data and key state changes.

### Global Search
Search entitled modules only. Phase 1 structured/full-text; later semantic search.

## Acceptance
Core continues functioning when every optional module is disabled.
