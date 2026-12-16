# Staffing Module

Purpose: connect demand with internal talent capacity.

## Availability
AVAILABLE, PARTIAL, ALLOCATED, BENCH, UNAVAILABLE plus `available_from` and available percentage. Allocation-derived availability should be reconciled by clear rules rather than manually drifting.

## Staffing Request
Demand can originate from Opportunity, Job, Project or manual request without requiring those optional modules. Store source reference only when module/entity exists.

Fields: title, requested roles/count, start/end, allocation %, location/timezone, seniority, English, budget/rate and requirements.

## Matching
Phase 1 deterministic scoring: required skills, preferred skills, seniority, availability, timezone, English, rate and relevant experience. Return score components and reasons.

AI recommendations are a separate feature layered over deterministic eligibility, not a replacement for it.

## Allocation
Talent ↔ Project/engagement assignment, start/end, percentage, billing/cost rate when Finance allowed. Prevent invalid overlapping capacity unless explicitly overridden with permission.

## Bench
People on bench, days on bench, cost (when Finance enabled), upcoming availability, available skills.

## Forecast
Capacity and demand by period, role/skill and team.

## Optional features
`staffing.matching`, `staffing.ai_recommendations`, `staffing.bench`, `staffing.forecast`.

## Events
StaffingRequestCreated, TalentAvailabilityChanged, AllocationCreated, AllocationChanged, AllocationEndingSoon.
