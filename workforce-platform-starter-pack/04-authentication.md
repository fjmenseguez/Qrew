# Authentication

Sign-in is a **global identity**. Organization access is membership + RBAC after the session exists.

## Providers (required product surface)
Users sign in with **one** of:
1. **Email and password**
2. **Google SSO** (OpenID Connect)
3. **Microsoft / Entra ID SSO** (OpenID Connect)

Enterprise SAML is later, not a third parallel login on the MVP screen.

A person may link more than one provider to the same user (e.g. password + Google on the same email). Login never checks plan names; it only authenticates the identity.

## User states
INVITED, ACTIVE, SUSPENDED, DEACTIVATED.

## Requirements
- secure HttpOnly cookies preferred for browser sessions where architecture permits
- OAuth callback must be the **browser origin** (`WEB_ORIGIN`) so the session cookie is set on the app host (Vite proxy in local, same site in production)
- CSRF protection when applicable; OAuth `state` + PKCE
- refresh/session rotation
- rate limiting for password auth endpoints
- MFA-ready design
- no secrets/tokens in logs
- session invalidation on suspension/deactivation
- invitation expiry
- verified email before privileged use as policy requires
- SSO users without a membership cannot enter an organization (invite or admin add still required)

## Organization membership
A global identity may belong to multiple organizations. Keep authentication identity separate from tenant membership/role assignments.
