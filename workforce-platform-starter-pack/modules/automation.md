# Automation Module

## Model
Trigger → Conditions → Actions.

## MVP triggers
Entity created, entity updated, status/stage changed, date reached, manual invocation.

Later: webhook, email received, schedule, AI condition.

## Conditions
Field comparisons, changed-from/to, related entity checks, AND/OR groups. Avoid arbitrary executable code.

## Actions
Create task, send notification/email, update field, create record, call webhook, enqueue AI capability.

## Execution
Persist definition version and execution history. Each execution/step records status, timestamps, errors and retry data.

## Safety
- idempotency keys
- recursion/loop protection
- max actions/depth
- tenant-scoped execution
- permission/service-account model defined explicitly
- secret references never embedded as plain text

## Events
WorkflowExecuted, WorkflowFailed.
