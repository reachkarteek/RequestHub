# Implementation Plan: Service Request Management Portal

**Branch**: `001-service-request-portal` | **Date**: 2026-12-12 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-service-request-portal/spec.md`

## Summary

Build SRMP as an interactive, locally hosted web application: Requesters self-register and
raise tickets via portal or email; Analysts and Team Leads work tickets through a
server-enforced lifecycle with SLA tracking; Team Leads/Admins get dashboards; Azure OpenAI
provides advisory categorization, summaries, reply drafts, sentiment, and similar tickets;
Admins manage users, teams, categories, SLA policies, and an append-only audit log.

Technical approach: npm-workspaces monorepo with a NestJS (TypeScript) REST API and a React
(Vite) SPA, PostgreSQL (with pgvector) as the sole datastore, pg-boss for background jobs,
local email/password auth (bcrypt, short-lived JWT + rotating DB-backed refresh tokens), all
run by Docker Compose with pgAdmin and Mailhog. See [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 5.x (strict) on Node.js 22 LTS (backend + frontend tooling)

**Primary Dependencies**: Backend — NestJS 11, Prisma ORM/Migrate, @nestjs/jwt, bcrypt,
class-validator, pg-boss, nodemailer, mailparser, Luxon, openai (AzureOpenAI client),
nestjs-pino, @nestjs/terminus. Frontend — React 19, Vite, React Router, TanStack Query,
React Hook Form + Zod, MUI, Recharts, openapi-typescript/openapi-fetch.

**Storage**: PostgreSQL 16 (`pgvector/pgvector:pg16` image; extensions `pgvector`, `pg_trgm`,
`citext`); attachments on a named Docker volume behind a `StorageProvider` interface.

**Testing**: Jest + Supertest + Testcontainers (backend unit/contract/integration); Vitest +
React Testing Library + MSW (frontend); Playwright (end-to-end on compose stack).

**Target Platform**: Linux containers via Docker Compose on a developer machine; browsers —
current Chrome, Edge, Firefox (desktop + tablet width). Future: AKS.

**Project Type**: Web application (SPA frontend + REST API backend + background workers in
the backend process).

**Performance Goals**: p95 < 2 s for ticket list/detail/dashboard views at 50 concurrent users
and 50,000 tickets (SC-002); email-to-ticket < 2 min (SC-004).

**Constraints**: Local hosting only; local DB-stored credentials (no external IdP); app fully
functional with AI disabled; no services beyond the mandated stack; one-command startup.

**Scale/Scope**: ~500 users, 50k tickets, 4 roles, ~25 screens, 7 user stories, ~38 API paths.

All Technical Context items resolved — no NEEDS CLARIFICATION remains (see research R1–R17).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Principle | How this plan complies | Pre | Post |
|---|-----------|------------------------|-----|------|
| I | Auditable Ticket Lifecycle | State machine implemented once in backend `TicketLifecycleService`, transition table in [data-model.md](data-model.md); `/transitions` endpoint returns `422` otherwise; `audit_entries` append-only via DB grants + trigger | ✅ | ✅ |
| II | Secure by Default | bcrypt cost 12; 15-min JWT + rotating hashed refresh tokens in HttpOnly cookie; global deny-by-default guard + `@Roles` + `TicketAccessPolicy` scope checks; lockout; DTO validation; secrets via `.env` (git-ignored) | ✅ | ✅ |
| III | Test-First & Contract-Verified | Tests written per task before implementation; contract tests per endpoint (success/validation/authz); exhaustive unit tests for lifecycle, SLA, RBAC; Testcontainers PostgreSQL; AI & mail behind mockable interfaces | ✅ | ✅ |
| IV | SLA First-Class | SLA policies/targets as data; UTC storage; pure `SlaCalculator` with pause handling; policy snapshot per ticket; derived `sla_state` | ✅ | ✅ |
| V | AI-Assisted, Human-Accountable | `AiProvider` interface + `NullAiProvider`; suggestions stored with outcome, applied only on explicit review; drafts never auto-sent; prompts versioned in repo; minimal inputs; accepted suggestions audited as `AI_SUGGESTED` | ✅ | ✅ |
| VI | Container-Native & AKS-Ready | Compose with frontend, backend, postgres, pgadmin, mailhog; stateless backend; env config; health endpoints; Prisma migrations; pg-boss safe across replicas; storage behind interface | ✅ | ✅ |
| VII | Observability & Simplicity | pino JSON logs with request IDs propagated into jobs; RFC 9457 errors; no Redis/search engine/vector DB — PostgreSQL covers queue, search, vectors | ✅ | ✅ |
| — | Tech constraints | Stack exactly as mandated; dashboards read analytics APIs; AI only via backend; email testable via Mailhog; idempotent intake | ✅ | ✅ |
| — | Workflow gates | Lint, typecheck, tests, migrations-on-fresh-DB in CI script; OpenAPI is the contract source | ✅ | ✅ |

**Result**: PASS (pre-research and post-design). Additions beyond the explicit stack —
pg-boss and pgvector — run inside PostgreSQL, introducing no new services; recorded below for
transparency.

## Project Structure

### Documentation (this feature)

```text
specs/001-service-request-portal/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/
│   └── openapi.yaml     # Phase 1 output — REST API contract
├── checklists/
│   └── requirements.md  # Spec quality checklist
└── tasks.md             # Phase 2 output (/speckit-tasks — not created here)
```

### Source Code (repository root)

```text
package.json                 # npm workspaces: backend, frontend; root lint/test scripts
docker-compose.yml           # frontend, backend, postgres, pgadmin, mailhog
docker-compose.dev.yml       # hot-reload overrides
.env.example
scripts/
└── send-test-email.ts       # dev helper for email intake (npm run dev:send-email)

backend/
├── Dockerfile
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts              # initial admin, priorities, categories, default SLA policy
├── src/
│   ├── main.ts
│   ├── app.module.ts
│   ├── common/              # guards (jwt, roles), decorators, problem-details filter,
│   │                        # request-id middleware, pagination, config
│   ├── auth/                # register, verify, login, refresh, logout, reset; lockout
│   ├── users/               # me endpoints, admin user management
│   ├── teams/  categories/  # admin reference data + lookups
│   ├── tickets/             # tickets controller/service, lifecycle service, access policy,
│   │                        # search, comments, timeline
│   ├── attachments/         # StorageProvider interface, local-volume adapter
│   ├── sla/                 # SlaCalculator (pure), policies, SLA monitor job
│   ├── email/               # outbound notifications, templates, inbound sources
│   │                        # (mailhog-api, imap), intake processor
│   ├── ai/                  # AiProvider, AzureOpenAiProvider, NullAiProvider, prompts/,
│   │                        # suggestion service, enrichment jobs
│   ├── reports/             # analytics queries, CSV export
│   ├── audit/               # AuditService (append-only), audit search
│   ├── jobs/                # pg-boss module, schedules (auto-close, SLA monitor, intake)
│   └── health/
└── test/
    ├── unit/                # lifecycle, sla calculator, access policy, intake parsing
    ├── contract/            # per-endpoint tests validated against openapi.yaml
    └── integration/         # Testcontainers flows (email intake, SLA jobs, audit immutability)

frontend/
├── Dockerfile               # build → nginx (proxies /api to backend)
├── nginx.conf
├── src/
│   ├── main.tsx  App.tsx  routes.tsx
│   ├── api/                 # generated types (openapi-typescript), client, auth refresh
│   ├── auth/                # AuthProvider, RequireRole, login/register/verify/reset pages
│   ├── features/
│   │   ├── tickets/         # list, detail, create, timeline, comment composer
│   │   ├── queue/           # analyst/team queues with SLA badges
│   │   ├── dashboards/      # five report pages + personal summary
│   │   ├── ai/              # suggestion panel, draft reply, similar tickets
│   │   └── admin/           # users, teams, categories, SLA policies, settings, audit, email log
│   ├── components/          # shared UI (layout, data grid wrappers, SLA badge, file upload)
│   └── lib/
└── tests/                   # Vitest component tests

e2e/
└── tests/                   # Playwright specs mirroring quickstart V1–V8
```

**Structure Decision**: Web application layout with `backend/` and `frontend/` as npm
workspaces plus a top-level `e2e/` package. Background jobs run inside the backend process
(via pg-boss) to avoid an extra container locally; the jobs module can later be started as a
separate worker deployment on AKS using the same image.

## Complexity Tracking

No constitution violations. Noted for transparency (not violations):

| Item | Why Needed | Simpler Alternative Rejected Because |
|------|------------|-------------------------------------|
| pg-boss job queue | Email polling, notifications, SLA monitor, auto-close, AI enrichment need retries and multi-replica safety | `@nestjs/schedule` alone is unsafe across AKS replicas and has no retry; Redis/BullMQ adds a service |
| pgvector extension | Similar-ticket recommendations (FR-028) | Full-text similarity alone gives weaker matches; kept as fallback |
| `StorageProvider` abstraction | Attachments must not block AKS move (Principle VI) | Direct filesystem writes would couple code to host volumes |
