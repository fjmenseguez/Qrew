# ADR-004: Domain/Application Events for Optional Module Integration

**Status:** Accepted

Use events to decouple optional modules when one module reacts to another's lifecycle event. Example: Recruiting emits CandidateHired; Talent consumes it if enabled. Start with in-process events plus BullMQ for durable/slow work; no Kafka initially.
