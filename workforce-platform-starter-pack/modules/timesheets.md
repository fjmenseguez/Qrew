# Timesheets Module

## Timesheet
Talent/person, period, status: DRAFT, SUBMITTED, APPROVED, REJECTED.

## Entry
Date, project/engagement reference, hours, description, optional billable flag.

## Workflow
Draft → submit → approval/rejection → correction/resubmit. Approval history is immutable.

## Rules
Configurable period (weekly/biweekly/monthly later), maximum hours/day, required descriptions and project eligibility.

## Integration
Can feed Finance actuals when Finance enabled. Finance must consume events/read public contracts, not reach into private Timesheet implementation.

## Events
TimesheetSubmitted, TimesheetApproved, TimesheetRejected.
