# Qrew

Modular, multi-tenant workforce platform by Distillery. It combines recruiting, CRM, talent, staffing, delivery, timesheets, finance, automation, and analytics in one app with per-module entitlements and role-based access.

- Product and architecture specs: [`workforce-platform-starter-pack`](./workforce-platform-starter-pack)
- UI: Distillery Pulse (light) with a tokenized dark theme. See `workforce-platform-starter-pack/07-ui-ux.md`.

## Stack

| Layer | Technology |
|---|---|
| Web | React 19, Vite 7, React Router 7, Tailwind CSS 4 |
| API | NestJS 11, Express, Swagger/OpenAPI |
| Database | PostgreSQL 16 with Prisma 6 |
| Jobs | BullMQ + Redis (worker, optional for the API) |
| Monorepo | pnpm workspaces + Turborepo |

## Repository layout

```
apps/
  api/        NestJS REST API (modules: crm, recruiting, talent, staffing, delivery, timesheets, finance, automation, analytics, ...)
  web/        React single-page app
  worker/     BullMQ worker (domain events, email delivery, scheduled maintenance)
api/          Vercel Serverless entrypoint for the API
packages/
  api-client/ Typed HTTP client used by the web app
  automation/ Workflow engine
  config/     Env schema and loaders (zod)
  database/   Prisma schema and generated client
  mail/       Mail transports (console, resend, webhook)
  types/      Shared domain types and constants
  ui/         Shared UI primitives
  validation/ Shared validation helpers
infrastructure/
  docker-compose.yml   Local stack (Postgres, Redis, migrate, api, worker, web)
  docker/              Dockerfiles and nginx config
```

## Prerequisites

- Node 22+
- pnpm 9.15+
- Docker Desktop (for local Postgres and Redis)

## Local development

```bash
cp .env.example .env
pnpm install
pnpm dev:deps        # starts Postgres (host port 5433) and Redis (6379)
pnpm db:setup        # generates Prisma client, applies migrations, seeds demo tenants
pnpm dev             # API, worker, and web in watch mode
```

| App | URL |
|---|---|
| Web | http://localhost:5173 |
| API health | http://localhost:3001/api/v1/health |
| OpenAPI (Swagger) | http://localhost:3001/api/docs |

Seed logins (password `QrewAdmin123!`):

- `alice@acme.test`: Acme Staffing, all modules enabled.
- `bob@northstar.test`: Northstar Consulting, Core only.

### Full stack in Docker

```bash
docker compose -f infrastructure/docker-compose.yml up -d --build
```

The web app is served at http://localhost:8080 and the API at http://localhost:3001.

## Configuration

All variables are documented in [`.env.example`](./.env.example).

### Tenant branding and sign-in

| Variable | Purpose |
|---|---|
| `TENANT_NAME` | Name shown on the sign-in page (default `DISTILLERY`). |
| `TENANT_LOGO_URL` | Public URL of the tenant logo. When empty, the initial of `TENANT_NAME` is shown. |
| `AUTH_LOGIN_MODE` | `ALL` (email/password and SSO), `PASSWORD_ONLY`, or `SSO_ONLY`. |

### Authentication

- Email and password, Google SSO, or Microsoft (Entra ID) SSO. No other identity providers are included.
- Google: set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
- Microsoft: set `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, and `MICROSOFT_TENANT` (default `common`).
- OAuth redirect URIs must match `WEB_ORIGIN`, for example `http://localhost:5173/api/v1/auth/oauth/google/callback`.

### Database and cache

- `DATABASE_URL`: PostgreSQL connection string.
- `REDIS_URL`: optional for the API. When empty, rate limiting falls back to in-process memory. The worker requires Redis.

### Email

`MAIL_PROVIDER` selects the transport:

- `console` (default, development): writes each message to a file under the OS temp directory `qrew-mail-outbox`. Messages are never logged because they contain one-time links. Production refuses this transport.
- `resend`: requires `RESEND_API_KEY`.
- `webhook`: POSTs the message JSON to `MAIL_WEBHOOK_URL`.

`MAIL_FROM` sets the sender address.

### File storage

Each organization connects its own storage in **Settings > File storage**: Amazon S3 (or S3-compatible), Azure Blob Storage, or Google Drive (service account plus shared folder). Credentials are sealed with AES-256-GCM using `STORAGE_ENCRYPTION_KEY`. Generate it with `openssl rand -base64 32` and keep it stable, because stored credentials cannot be opened with a different key.

Candidate resumes accept PDF or DOCX up to 10 MB. The file type is checked from the content.

## Modules

- **Recruiting**: candidates, jobs (with publish flag and public careers page), interviews, offers, submission board, rich-text job descriptions.
- **CRM**: accounts (Account 360° workspace with contract admin, related records, jobs, applicants, placements, and activity), contacts, leads, opportunities, configurable pipeline, forecast, and lead conversion.
- **Talent**: people, skill matrix, certifications, career goals, compensation and capacity, feature-gated performance.
- **Staffing**: requests, deterministic matching, allocations (percent or hours per week), bench, and forecast.
- **Delivery**: projects linked to clients, default task catalog with per-task bill and pay rates, team allocations with optional end dates, milestones, and health snapshots.
- **Timesheets**: daily, weekly, and monthly views; quick week copy; holidays (preloaded for US, AR, and MX, plus custom); vacation import from CSV; draft, submit, approve, reject, and unsubmit workflow. Hours are stored as minutes.
- **Finance**: integer-cent rates, forecast from allocations, actuals from approved timesheets. Margin requires `finance.margin.read`.
- **Automation**: trigger, condition, and action workflows with execution history. Webhook secrets are never stored in plaintext.
- **Analytics**: curated dashboards for recruiting, CRM, talent, staffing, delivery, and finance, with CSV export and saved reports that honor entitlements and field-level permissions.

### Public API

Each organization can create API keys in Settings. The secret is shown once and never stored in plaintext. Send it as `Authorization: Bearer <key>` or `X-Api-Key`.

## Deploying to Vercel + Supabase

The web app and the API can run in a single Vercel project:

- `vercel.json` builds `@qrew/api` and `@qrew/web`, runs Prisma 8 `db migrate` against `DATABASE_URL` during the Vercel build (so a new environment gets schema updates without a manual migrate), serves `apps/web/dist`, and routes `/api/*` to the Serverless function in `api/index.js`.
- Use Supabase Postgres for `DATABASE_URL`.
- Leave `REDIS_URL` **empty** on Vercel. A localhost or unreachable Redis URL makes the API hang until `FUNCTION_INVOCATION_TIMEOUT`. The `worker` is not deployed on Vercel.

Environment variables to set in Vercel:

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `WEB_ORIGIN` | `https://<your-app>.vercel.app` |
| `COOKIE_SECURE` | `true` |
| `DATABASE_URL` | Supabase **Session pooler** URI (`*.pooler.supabase.com`, port `5432`) with `?schema=public`. Do not use `db.*.supabase.co`. |
| `REDIS_URL` | Leave empty on Vercel. Do not set `redis://localhost:6379`. |
| `TENANT_NAME`, `TENANT_LOGO_URL`, `AUTH_LOGIN_MODE` | Branding and sign-in mode |
| `STORAGE_ENCRYPTION_KEY` | Output of `openssl rand -base64 32` |
| `MAIL_PROVIDER`, `MAIL_FROM`, plus the matching provider key | Transactional email (not `console`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Required for **Continue with Google** (`AUTH_LOGIN_MODE` `ALL` or `SSO_ONLY`). In Google Cloud Console, set redirect URI to `https://<your-app>.vercel.app/api/v1/auth/oauth/google/callback`. |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_TENANT` | Optional Microsoft SSO |

Vercel applies schema updates on each Production/Preview **build** (`db:migrate`). The command signs the database when it already matches the Prisma 8 contract, or runs `prisma db update` when an existing Prisma 6 database still differs (nullable array columns, enums, and similar). It never applies the empty-database baseline onto a live schema. It fails the build if `DATABASE_URL` is missing or points at localhost on Vercel. The serverless function does **not** run migrate on cold start. A long-running API process (`pnpm --filter @qrew/api start` or Docker) migrates on boot. After a schema change: edit `apps/api/prisma/schema.prisma`, then `pnpm --filter @qrew/api prisma:generate` (`contract emit`), `prisma migration plan --name <change>`, and `db:migrate`. Do not run the seed in production, because it creates demo tenants.

To migrate a database without deploying:

```bash
DATABASE_URL="postgresql://..." pnpm --filter @qrew/api db:migrate
```

## Scripts

| Script | Purpose |
|---|---|
| `pnpm dev` | API, worker, and web in watch mode |
| `pnpm dev:deps` / `pnpm dev:deps:down` | Start or stop Postgres and Redis |
| `pnpm db:setup` | Generate Prisma client, apply migrations, and seed demo tenants |
| `pnpm build` | Build all packages and apps |
| `pnpm lint` | Lint all packages |
| `pnpm test` | Run all tests |
| `pnpm format` / `pnpm format:check` | Prettier |
| `pnpm --filter @qrew/api set-invited-passwords` | Set a password for invited users (`SET_PASSWORD` + `SET_PASSWORD_EMAILS`) |

Upgrading an existing database: run `pnpm db:setup`. The seed syncs new permissions to existing organizations.

## Documentation

- [`docs/how-qrew-works.md`](./docs/how-qrew-works.md): how Qrew works today, and how Humand + Target Recruit (Salesforce) feed the data
- [`AGENTS.md`](./AGENTS.md): contributor and agent guidance
- [`workforce-platform-starter-pack/`](./workforce-platform-starter-pack): product vision, architecture, ADRs, module specs, and UI/UX guidelines
