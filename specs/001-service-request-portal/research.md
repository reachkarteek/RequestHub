# Research: Service Request Management Portal

**Feature**: 001-service-request-portal | **Date**: 2026-12-12

The stack is largely fixed by the constitution (React, NestJS, PostgreSQL, Azure OpenAI,
Docker Compose with pgAdmin and Mailhog). Research below resolves the remaining open choices.

## R1. Runtime & language

- **Decision**: Node.js 22 LTS, TypeScript 5.x (strict) for both frontend and backend; npm
  workspaces monorepo (`backend/`, `frontend/`).
- **Rationale**: One language end to end; LTS support window covers the project; workspaces
  give a single install/lint/test entry point without extra tooling.
- **Alternatives**: Nx/Turborepo (unneeded orchestration for two packages — rejected under
  Principle VII); separate repos (harder local setup).

## R2. ORM & migrations

- **Decision**: Prisma ORM with Prisma Migrate (versioned SQL migrations committed to repo).
- **Rationale**: Generated type-safe client, declarative schema readable by reviewers,
  migrations satisfy Principle VI; supports raw SQL for full-text search and reporting queries.
- **Alternatives**: TypeORM (more Nest-native but weaker migration ergonomics and typing);
  Drizzle (good, but smaller ecosystem for Nest); Knex (too low-level for this domain).

## R3. Authentication & sessions

- **Decision**: Email + password; bcrypt (cost 12). Access token = JWT (15 min) held in memory
  on the client and sent as `Authorization: Bearer`. Refresh token = opaque random 256-bit value
  in an `HttpOnly; Secure; SameSite=Strict` cookie scoped to `/api/v1/auth`, stored hashed
  (SHA-256) in `refresh_tokens`, rotated on every use with reuse detection (reuse revokes the
  whole token family). Absolute refresh lifetime 7 days, idle 24h.
- **Session invalidation** (FR-004): `users.token_version` is embedded in JWTs; incrementing it
  on sign-out-everywhere, deactivation, or password change invalidates outstanding access
  tokens at the next request, and all refresh tokens are revoked.
- **Lockout** (FR-005): `failed_login_count` + `locked_until` on user; 5 failures → 15 min.
- **Verification & reset**: Single-use tokens stored hashed in `user_tokens` with purpose
  (`email_verify` 24h, `password_reset` 1h). Reset responses are identical for known/unknown
  emails.
- **Rationale**: Matches BRD (JWT, refresh tokens, bcrypt) and Principle II; keeps refresh
  tokens out of JavaScript reach; DB-backed refresh enables revocation.
- **Alternatives**: Server-side sessions with cookies only (simpler, but BRD specifies JWT and
  AKS horizontal scale favours stateless access tokens); argon2id (stronger, but BRD names
  bcrypt).
- **CSRF**: Refresh endpoint is cookie-authenticated → protected by `SameSite=Strict` plus a
  required custom header (`X-Requested-With`); all other endpoints use bearer tokens.

## R4. Authorization model

- **Decision**: NestJS guards: `JwtAuthGuard` global (deny-by-default, `@Public()` opt-out),
  `RolesGuard` with `@Roles()` decorator, plus resource-scoped policy checks in services
  (`TicketAccessPolicy`) for requester-ownership and team scope (FR-008/009).
- **Rationale**: Role checks alone cannot express "own tickets" / "team tickets"; keeping scope
  checks in the service layer satisfies Principle I (server is the authority).
- **Alternatives**: CASL (powerful but extra abstraction for 4 roles — deferred).

## R5. Background jobs & scheduling

- **Decision**: `pg-boss` (PostgreSQL-backed job queue) for email intake polling, outbound
  notifications, SLA evaluation (every minute), auto-close of resolved tickets (hourly), and
  AI enrichment jobs.
- **Rationale**: No additional infrastructure (Redis) beyond the mandated stack; durable,
  retryable, works across multiple replicas on AKS (singleton/cron jobs use pg-boss locking).
- **Alternatives**: BullMQ (needs Redis — new service, rejected under Principle VII);
  `@nestjs/schedule` cron alone (not safe across replicas, no retries).

## R6. Inbound email (local)

- **Decision**: `InboundMailSource` interface with two adapters: `MailhogApiSource` (local —
  polls Mailhog HTTP API `/api/v2/search?kind=to&query=support@...`, then deletes processed
  messages) and `ImapSource` (future/hosted, via `imapflow`). Messages parsed with `mailparser`.
  Idempotency via unique `inbound_emails.message_id` (RFC 5322 Message-ID; fallback SHA-256 of
  raw source). Reply threading by `[SR-000123]` token in subject, then `In-Reply-To`/
  `References` headers matched against stored outbound Message-IDs.
- **Rationale**: Mailhog captures SMTP but offers no IMAP; its HTTP API lets local developers
  "send" an email to the support address with any SMTP client and see it become a ticket.
- **Alternatives**: GreenMail (has IMAP but not in the mandated stack); Mailpit (maintained
  successor to Mailhog with compatible API — viable swap later, noted for the team).

## R7. Outbound email

- **Decision**: Nodemailer over SMTP to `mailhog:1025` locally; templates in Handlebars;
  each send recorded in `notifications` with generated Message-ID used for reply threading.
  Sent via pg-boss jobs with retry/backoff.
- **Alternatives**: Provider SDKs (SendGrid etc.) — unnecessary for local hosting.

## R8. SLA calculation

- **Decision**: Dedicated pure `SlaCalculator` module using Luxon for time zone–aware
  business-hours arithmetic (working days, hours window, holiday list). Ticket stores
  `response_due_at`, `resolution_due_at`, `first_responded_at`, `sla_paused_at`,
  `sla_paused_total_seconds`, and the `sla_policy_id` snapshot used at creation. Pause on entry
  to `Pending User`; on exit, due times are recomputed by adding paused business time. Status
  (`on_track` / `at_risk` / `breached`) computed from stored data; a minute-level job emits
  one-time at-risk/breach notifications, recorded via `sla_events` (unique per ticket+type).
- **Rationale**: Pure function is exhaustively unit-testable (Principle III/IV); snapshotting
  policy satisfies edge case "policy change does not alter open tickets".
- **Alternatives**: DB-side SQL calculation (hard to test, hard to read); date-fns-tz
  (workable, Luxon has cleaner interval/zone APIs).

## R9. Search

- **Decision**: PostgreSQL full-text search (`tsvector` generated column on title +
  description, GIN index) plus B-tree indexes on filter columns; trigram index (`pg_trgm`) on
  reference and title for partial matches.
- **Rationale**: Meets SC-002 at 50k tickets without a search engine.
- **Alternatives**: Elasticsearch/OpenSearch (new infrastructure, overkill at this scale).

## R10. AI integration

- **Decision**: Official `openai` npm SDK `AzureOpenAI` client behind an `AiProvider`
  interface with a `NullAiProvider` used when credentials are absent or AI is disabled by
  admin (FR-030). Chat deployment (e.g., `gpt-4o-mini`-class) for categorization (JSON
  schema-constrained output restricted to active category IDs), summarization, reply drafts,
  and sentiment. Embeddings deployment (`text-embedding-3-small`, 1536 dims) stored via
  `pgvector` for similar-ticket search; fallback to full-text similarity when embeddings are
  unavailable. Calls run as background jobs with 10s timeout and 2 retries; results stored in
  `ai_suggestions`. Prompts versioned under `backend/src/ai/prompts/` with a `prompt_version`
  recorded on each suggestion. Inputs limited to ticket title/description/comments (no
  requester email or credentials).
- **Rationale**: Satisfies Principle V (advisory, isolated, graceful degradation, versioned
  prompts, data minimization). pgvector keeps similarity inside PostgreSQL (image
  `pgvector/pgvector:pg16`).
- **Alternatives**: Dedicated vector DB (new infra); LangChain (unneeded abstraction).

## R11. Frontend stack

- **Decision**: React 19 + Vite, React Router, TanStack Query for server state, React Hook
  Form + Zod for forms, MUI (Material UI) for components/data grid, Recharts for dashboards.
  API types generated from `contracts/openapi.yaml` via `openapi-typescript` with
  `openapi-fetch` client; an interceptor handles silent token refresh (FR-004).
- **Rationale**: Mature, accessible component library accelerates admin/data-heavy screens;
  generated types keep frontend in lockstep with contract.
- **Alternatives**: Tailwind + shadcn/ui (more design effort); Redux Toolkit (server-state
  library is a better fit).

## R12. Attachments

- **Decision**: `StorageProvider` interface; `LocalVolumeStorage` writes to a named Docker
  volume mounted at `/data/attachments`; metadata in `attachments` table. Max 10 MB/file,
  5 per ticket/comment; allow-list of MIME types verified by magic bytes (`file-type`).
  Downloads streamed through an authorized endpoint (never served statically).
- **Rationale**: Named volume is acceptable locally; the interface lets an Azure Blob adapter
  replace it for AKS without code changes elsewhere (Principle VI).
- **Alternatives**: Store bytes in PostgreSQL (`bytea`) — simplest but bloats DB and backups.

## R13. Concurrency control

- **Decision**: Optimistic locking with integer `version` on tickets; update requests carry
  `version`; mismatch → `409 Conflict` with current state (edge case: simultaneous edits).

## R14. Reporting

- **Decision**: Analytics module with SQL aggregate queries (Prisma `$queryRaw`) over tickets
  and SLA fields; indexes on `(status)`, `(team_id, created_at)`, `(assignee_id, status)`,
  `(category_id, created_at)`. CSV export streamed server-side with the same filters.
  Materialized views deferred until measurements show need.

## R15. Observability & errors

- **Decision**: `nestjs-pino` JSON logs with `x-request-id` correlation (generated if absent,
  propagated into job payloads); global exception filter producing RFC 9457 Problem Details
  (`application/problem+json`); `/health/live` and `/health/ready` via `@nestjs/terminus`
  (DB + queue checks).

## R16. Testing

- **Decision**: Backend — Jest unit tests; Supertest contract/integration tests against
  PostgreSQL via Testcontainers; `nock`/fake providers for Azure OpenAI and in-memory mail
  source for email. Frontend — Vitest + React Testing Library + MSW. End-to-end — Playwright
  against the Docker Compose stack (including Mailhog API assertions for emails).
  Contract conformance: responses validated against `openapi.yaml` in integration tests.

## R17. Local deployment

- **Decision**: `docker compose up` brings up `frontend` (Vite build served by nginx, proxying
  `/api` to backend), `backend`, `postgres` (pgvector image), `pgadmin`, `mailhog`. Backend
  container runs `prisma migrate deploy` then a seed (initial admin from env, default
  priorities/categories/SLA policy) on start. Dev mode override file enables hot reload.
  Configuration via `.env` (template `.env.example` committed; `.env` git-ignored).
