# Qrew

Modular, multi-tenant workforce platform. Product and architecture specs live in [`workforce-platform-starter-pack`](./workforce-platform-starter-pack). UI follows Distillery Pulse in light mode and a tokenized dark mode (`07-ui-ux.md`).

## Prerequisites

- Node 22+
- pnpm 9.15+
- Docker Desktop running (Postgres + Redis)

## Setup

```bash
cp .env.example .env
pnpm install
pnpm dev:deps
pnpm db:setup
pnpm dev
```

| App | URL |
|---|---|
| Web | http://localhost:5173 |
| API | http://localhost:3001/api/v1/health |
| OpenAPI | http://localhost:3001/api/docs |

Seed logins (password `QrewAdmin123!`):

- `alice@acme.test` — Acme Staffing, CRM + Recruiting + Talent + Staffing + Delivery + Timesheets + Finance + Automation + Analytics
- `bob@northstar.test` — Northstar Consulting, Core only

Sign-in is email/password, Google SSO, or Microsoft SSO. Set `GOOGLE_*` / `MICROSOFT_*` in `.env` and register the callback URLs from `.env.example`.

Recruiting (Acme): candidates, jobs, interviews, offers, and a submission board at `/recruiting`.

CRM (Acme): accounts, contacts, leads, opportunities, configurable pipeline, forecast, and lead conversion at `/crm`.

Talent (Acme): people, skill matrix, certifications, career goals, and feature-gated performance at `/talent`. Hired recruiting placements create a TalentProfile when Talent is enabled.

Staffing (Acme): requests, deterministic matching, allocations, bench, and forecast at `/staffing`.

Delivery (Acme): projects, manual + allocation-derived teams, milestones, and health snapshots at `/delivery`.

Timesheets (Acme): weekly draft → submit → approve/reject at `/timesheets`. Hours are stored as minutes.

Finance (Acme): integer-cent rates, forecast from allocations, actuals from approved timesheets at `/finance`. Margin requires `finance.margin.read`.

Automation (Acme): trigger/condition/action workflows and execution history at `/automation`. Webhook secrets are never stored in plaintext.

Analytics (Acme): curated recruiting, CRM, talent, staffing, delivery, and finance dashboards at `/analytics`. CSV export and saved reports honor source-module entitlements and field-level finance/CRM permissions.

Background worker (`apps/worker`): BullMQ queues for domain events (audit + automation runs), email delivery, and maintenance. Scheduled jobs run `milestone-scan` every 15 minutes (fires `MilestoneDue`) and `maintenance-cleanup` daily at 03:00 UTC. Failed jobs retry with exponential backoff; permanent failures (for example, an invalid recipient) are not retried.

Email (`packages/mail`): choose the transport with `MAIL_PROVIDER`:

- `console` (default, development): writes each message as a file to `qrew-mail-outbox` under the OS temp directory. Messages are never logged, because they contain one-time links.
- `resend`: requires `RESEND_API_KEY`.
- `webhook`: POSTs the message JSON to `MAIL_WEBHOOK_URL`.

`MAIL_FROM` sets the sender address. Production refuses the `console` transport.

File storage: each organization connects its own storage in Settings > File storage. Supported providers: Amazon S3 (or an S3-compatible endpoint), Azure Blob Storage, and Google Drive (service account + shared folder). Credentials are sealed with AES-256-GCM using `STORAGE_ENCRYPTION_KEY` (generate with `openssl rand -base64 32`; keep it stable, because stored credentials cannot be opened with a different key). Run "Test connection" after saving. Candidate resumes can be uploaded as PDF or DOCX (10 MB max); the type is checked from the file contents, and originals are downloaded through the API with an audit entry. The provider and location cannot change while files are stored.

Upgrading an existing database: run `pnpm db:setup` (or `pnpm --filter @qrew/api db:migrate` followed by `pnpm --filter @qrew/api db:seed`). The seed syncs the new `settings.storage.manage` permission to existing organizations; administrators receive it automatically.

External API access: create an organization API key in Settings. Authorize in Swagger at http://localhost:3001/api/docs with `Authorization: Bearer <key>` or `X-Api-Key`. The secret is shown once and never stored in plaintext.

## Scripts

| Script | Purpose |
|---|---|
| `pnpm dev` | API, worker, and web in watch mode |
| `pnpm dev:deps` | Start Postgres and Redis |
| `pnpm db:setup` | Apply migrations and seed two isolated tenants |
| `pnpm lint` / `pnpm test` / `pnpm build` | CI-equivalent checks |
