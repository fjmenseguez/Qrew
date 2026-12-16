# ADR-003: Shared-Database Multi-Tenancy

**Status:** Accepted

Tenant-owned rows carry `organization_id`. Server-side tenant context and repository/query enforcement are mandatory. Cross-tenant negative tests are required. Dedicated enterprise databases remain a future option.
