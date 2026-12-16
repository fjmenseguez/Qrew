# CRM Module

## Account
Company/client profile: name, website, industry, size, country, status, owner, source, notes. Tabs: overview, contacts, opportunities, jobs/projects when corresponding modules enabled, documents, activity.

## Contact
Account relationship, identity/contact info, title, LinkedIn, owner/status, activities/tasks/notes.

## Lead
NEW → CONTACTED → QUALIFIED/UNQUALIFIED → CONVERTED. Conversion creates Account + Contact and optionally Opportunity transactionally/idempotently.

## Opportunity
Account, owner, name, type, amount/currency, probability, expected close date, configurable stage, loss reason. Kanban and table views.

## Pipeline & Forecast
Pipeline value, weighted pipeline, win rate, deal size, sales cycle, closing-soon. Forecast categories may be introduced after core opportunity workflow.

## Configurable pipeline
Stages are organization-configurable with stable ordering and terminal semantics (won/lost).

## Events
LeadConverted, OpportunityStageChanged, OpportunityWon, OpportunityLost.

## Permissions
Separate account/contact/lead/opportunity read/create/update/delete plus sensitive forecast administration.
