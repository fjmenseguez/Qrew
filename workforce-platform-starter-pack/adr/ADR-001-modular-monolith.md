# ADR-001: Modular Monolith

**Status:** Accepted

## Decision
Start with a NestJS modular monolith in one deployable API plus a worker process.

## Why
Fast product iteration, simpler transactions/operations and lower infrastructure overhead while preserving domain boundaries.

## Consequences
Modules own their business logic. Optional cross-module reactions use events/contracts. No direct private-table shortcuts. Services may be extracted later only with measured scaling/team/deployment reasons.
