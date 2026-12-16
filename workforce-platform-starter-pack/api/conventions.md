# API Conventions

Base: `/api/v1`.

## Resources
Use nouns and conventional verbs:
- GET `/candidates`
- POST `/candidates`
- GET `/candidates/:id`
- PATCH `/candidates/:id`
- DELETE `/candidates/:id`
- GET `/jobs/:id/submissions`

## Pagination
Return:
```json
{
  "data": [],
  "pagination": {
    "page": 1,
    "pageSize": 25,
    "total": 0,
    "totalPages": 0
  }
}
```
Default 25, enforce a maximum.

## Filtering/sorting
Use explicit allow-listed fields. Never map arbitrary client strings into raw SQL/order expressions.

## Errors
Stable machine-readable code plus safe human message:
```json
{
  "error": {
    "code": "FEATURE_NOT_ENABLED",
    "message": "This feature is not enabled for the organization.",
    "requestId": "..."
  }
}
```

Suggested categories: VALIDATION_ERROR, UNAUTHENTICATED, FORBIDDEN, MODULE_NOT_ENABLED, FEATURE_NOT_ENABLED, USAGE_LIMIT_REACHED, NOT_FOUND, CONFLICT, RATE_LIMITED, INTERNAL_ERROR.

## Concurrency
Use optimistic concurrency/versioning where conflicting edits are likely.

## Idempotency
Support idempotency keys for high-risk creation/action endpoints and webhook processing where duplicate execution would be harmful.

## OpenAPI
Every public endpoint, request DTO, response and relevant error must be represented in OpenAPI.
