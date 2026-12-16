# Workforce Platform — Starter Pack

Production-oriented specification pack for a modular, multi-tenant, AI-native Workforce SaaS.

## Product scope
The platform combines:
- Core platform & identity
- CRM
- Recruiting / ATS
- Talent Management
- Staffing
- Delivery
- Timesheets
- Finance
- Automation
- Analytics
- AI

The product is **not** a single-purpose ATS. Organizations can enable/disable modules and features independently, subject to dependencies and entitlements.

## Technology baseline
- React + TypeScript + Vite
- Node.js + NestJS
- PostgreSQL + Prisma
- Redis + BullMQ
- S3-compatible object storage
- Turborepo monorepo
- Docker + GitHub Actions
- Provider-agnostic AI Gateway supporting OpenAI, Anthropic and Gemini

## Recommended implementation order
1. Foundation
2. Recruiting
3. CRM
4. AI Recruiting
5. Talent
6. Staffing
7. Delivery
8. Timesheets & Finance
9. Automation
10. Analytics

Read `CLAUDE.md` before generating code. Architectural decisions in `/adr` are authoritative. UI/UX in `07-ui-ux.md` is authoritative: Light matches Distillery Pulse; Dark uses the same language.
