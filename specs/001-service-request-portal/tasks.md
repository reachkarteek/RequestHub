---

description: "Task list for Service Request Management Portal (SRMP)"
---

# Tasks: Service Request Management Portal

**Input**: Design documents from `specs/001-service-request-portal/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/openapi.yaml](contracts/openapi.yaml),
[quickstart.md](quickstart.md)

**Tests**: INCLUDED. Constitution Principle III (Test-First & Contract-Verified) is
NON-NEGOTIABLE: every story's tests are written first and MUST fail before implementation.
Contract tests validate responses against `specs/001-service-request-portal/contracts/openapi.yaml`.

**Organization**: Tasks are grouped by user story. Phases follow spec priority:
US1 (P1) → US2 (P1) → US3, US4, US5, US7 (P2) → US6 (P3). Story labels keep the spec's numbering.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: User story from spec.md (US1–US7)

## Path Conventions

- Backend: `backend/src/`, `backend/test/{unit,contract,integration}/`, `backend/prisma/`
- Frontend: `frontend/src/`, `frontend/tests/`
- End-to-end: `e2e/tests/`
- Role abbreviations: REQ = Requester, ANL = Support Analyst, TL = Team Lead, ADM = Administrator

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Monorepo, tooling, containers

- [X] T001 Create root `package.json` with npm workspaces `["backend","frontend","e2e"]`, `engines.node ">=22"`, and root scripts `lint`, `typecheck`, `test`, `test:e2e`, `dev:send-email`; add `.gitignore` (node_modules, dist, `.env`, coverage, playwright-report) and `.nvmrc` (`22`)
- [X] T002 Scaffold NestJS 11 app in `backend/` (TypeScript strict, `tsconfig.json` with `strict: true`), with `backend/src/main.ts` setting global prefix `api/v1`, and `backend/package.json` scripts `start`, `start:dev`, `build`, `test`, `test:unit`, `test:contract`, `test:integration`, `prisma:migrate`, `seed`, `seed:demo`
- [X] T003 [P] Scaffold React 19 + Vite + TypeScript app in `frontend/` with React Router, TanStack Query, MUI, React Hook Form, Zod, Recharts, openapi-fetch dependencies; Vite dev proxy `/api` → `http://localhost:3000`
- [X] T004 [P] Scaffold Playwright package in `e2e/` with `e2e/playwright.config.ts` (baseURL `http://localhost:8080`) and helper `e2e/tests/support/mailhog.ts` to query the Mailhog API `http://localhost:8025/api/v2`
- [X] T005 [P] Configure ESLint (typescript-eslint) + Prettier at root in `eslint.config.mjs` and `.prettierrc`, applied to all workspaces
- [X] T006 [P] Configure Jest for backend in `backend/jest.config.ts` with projects `unit`, `contract`, `integration` mapped to `backend/test/unit`, `backend/test/contract`, `backend/test/integration`
- [X] T007 [P] Configure Vitest + React Testing Library + MSW in `frontend/vitest.config.ts` and `frontend/tests/setup.ts`
- [X] T008 Create `docker-compose.yml` with services `postgres` (image `pgvector/pgvector:pg16`, named volume `pgdata`, healthcheck), `pgadmin` (port 5050), `mailhog` (ports 1025 SMTP, 8025 UI/API), `backend` (depends on healthy postgres; named volume `attachments` at `/data/attachments`), `frontend` (port 8080)
- [X] T009 [P] Create `docker-compose.dev.yml` override mounting `backend/src` and `frontend/src` with hot reload (`npm run start:dev`, `vite`)
- [X] T010 [P] Create `backend/Dockerfile` (multi-stage Node 22; entrypoint runs `npx prisma migrate deploy && node dist/prisma/seed.js && node dist/src/main.js`)
- [X] T011 [P] Create `frontend/Dockerfile` (build → nginx) and `frontend/nginx.conf` serving SPA with history fallback and proxying `/api/` to `http://backend:3000`
- [X] T012 [P] Create `.env.example` documenting `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_ACCESS_TTL=900`, `REFRESH_TTL_DAYS=7`, `REFRESH_IDLE_HOURS=24`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SMTP_HOST=mailhog`, `SMTP_PORT=1025`, `MAILHOG_API_URL=http://mailhog:8025`, `SUPPORT_ADDRESS=support@srmp.local`, `APP_BASE_URL=http://localhost:8080`, `ATTACHMENTS_DIR=/data/attachments`, `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_API_VERSION`, `AZURE_OPENAI_CHAT_DEPLOYMENT`, `AZURE_OPENAI_EMBEDDING_DEPLOYMENT`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Config, persistence, auth framework, RBAC, audit, errors, logging, jobs, email transport, API client

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

### Tests for Foundation (write first, must fail)

- [X] T013 [P] Unit test for `RolesGuard` and global `JwtAuthGuard` (deny-by-default; `@Public()` bypass; role mismatch → 403; `token_version` mismatch → 401; `must_change_password` user → 403 `password-change-required` except `GET /me`, `POST /me/password`, `POST /auth/logout`) in `backend/test/unit/common/guards.spec.ts`
- [X] T014 [P] Unit test for `ProblemDetailsFilter` producing RFC 9457 `application/problem+json` with `type`, `title`, `status`, `detail`, `requestId`, `errors[]`, and never leaking stack traces, in `backend/test/unit/common/problem-details.filter.spec.ts`
- [X] T015 [P] Integration test proving `audit_entries` is append-only: app DB role `UPDATE`/`DELETE` fail and trigger rejects modification, in `backend/test/integration/audit-immutability.int-spec.ts`
- [X] T016 [P] Contract test for `GET /health/live` and `GET /health/ready` (200; 503 when DB unreachable) in `backend/test/contract/health.contract-spec.ts`

### Implementation for Foundation

- [X] T017 Create test harness: Testcontainers PostgreSQL (`pgvector/pgvector:pg16`) bootstrap applying migrations, Nest app factory, auth helper issuing tokens per role, and OpenAPI response validator loading `specs/001-service-request-portal/contracts/openapi.yaml`, in `backend/test/support/{db.ts,app.ts,auth.ts,openapi-validator.ts}`
- [X] T018 Implement typed config module validating env vars from `.env.example` (fail fast on missing required) in `backend/src/common/config/config.module.ts` and `backend/src/common/config/env.schema.ts`
- [X] T019 Create Prisma schema foundation in `backend/prisma/schema.prisma`: enums `Role` (`REQUESTER`, `ANALYST`, `TEAM_LEAD`, `ADMIN`), `UserStatus` (`PENDING_VERIFICATION`, `ACTIVE`, `DEACTIVATED`), `AuditSource` (`PORTAL`, `EMAIL`, `SYSTEM`, `AI_SUGGESTED`), `UserTokenPurpose` (`EMAIL_VERIFY`, `PASSWORD_RESET`); models `User` (email citext "unique, valid email, ≤ 254 chars"; display_name "1–100 chars"; password_hash "bcrypt, cost 12"; role; status; team_id "required for ANALYST/TEAM_LEAD; null for REQUESTER; optional for ADMIN"; must_change_password; failed_login_count; locked_until; token_version; notification_prefs jsonb; last_login_at), `RefreshToken` (family_id, token_hash "SHA-256, unique", expires_at, last_used_at, revoked_at, replaced_by_id, user_agent, ip), `UserToken` (purpose, token_hash unique, expires_at, used_at), `Team` (name "unique, 1–80"), `Category` (name "unique per team, 1–80", team_id, active), `Priority` (smallint id, code "unique: P1–P4"), `SlaPolicy`, `SlaTarget`, `AuditEntry` (bigint identity id, occurred_at, actor_id, actor_role, action, entity_type, entity_id, before/after jsonb, source, request_id, ip), `SystemSetting` (key text PK, value jsonb), `Notification` (recipient_id, ticket_id nullable, event, channel `EMAIL`, message_id "unique, outbound RFC Message-ID", status `QUEUED`/`SENT`/`FAILED`, attempts, sent_at); UUID v7 PKs; `created_at`/`updated_at` on mutable tables
- [X] T020 Generate initial migration `backend/prisma/migrations/0001_foundation/migration.sql` enabling extensions `citext`, `pg_trgm`, `vector`; add SQL creating app role grants (`INSERT, SELECT` only on `audit_entries`), trigger `audit_entries_no_modify` raising on `UPDATE`/`DELETE`, and indexes `(entity_type, entity_id)`, `(actor_id, occurred_at)`, `(occurred_at)` on `audit_entries`
- [X] T021 Implement `PrismaService` (lifecycle hooks, `$transaction` helper) in `backend/src/common/prisma/prisma.service.ts` and `prisma.module.ts`
- [X] T022 [P] Implement request-id middleware (accept/generate `x-request-id`, echo in response, store in AsyncLocalStorage) in `backend/src/common/request-context/request-context.middleware.ts` and `request-context.ts`
- [X] T023 [P] Configure `nestjs-pino` JSON logging including `requestId`, `userId`, and redaction of `authorization`, `cookie`, `password` fields in `backend/src/common/logging/logging.module.ts`
- [X] T024 [P] Implement `ProblemDetailsFilter` (global) mapping validation, auth, forbidden, not-found, conflict (`409`), invalid-transition (`422`), and unknown errors in `backend/src/common/errors/problem-details.filter.ts` and domain error classes in `backend/src/common/errors/domain-errors.ts`
- [X] T025 [P] Configure global `ValidationPipe` (whitelist, forbidNonWhitelisted, transform) in `backend/src/main.ts` and shared pagination DTO (`page` ≥ 1 default 1, `pageSize` 1–100 default 25) + `PageMeta` response helper in `backend/src/common/pagination/pagination.ts`
- [X] T026 Implement `JwtAuthGuard` (global, deny-by-default, validates `sub`, `role`, `tv` claim against `users.token_version`, rejects non-ACTIVE users; while `must_change_password` is true allows only `GET /me`, `POST /me/password`, `POST /auth/logout` and returns `403` with problem type `password-change-required` for everything else — FR-006) and `@Public()` decorator in `backend/src/common/guards/jwt-auth.guard.ts` and `backend/src/common/decorators/public.decorator.ts`
- [X] T027 Implement `RolesGuard` + `@Roles(...)` decorator + `@CurrentUser()` param decorator in `backend/src/common/guards/roles.guard.ts` and `backend/src/common/decorators/{roles,current-user}.decorator.ts`; denied requests call `AuditService.record('access.denied', ...)`
- [X] T028 Implement `AuditService.record({action, entityType, entityId, before, after, source, actor})` capturing actor role snapshot, request id, and IP from request context, writing only changed fields, in `backend/src/audit/audit.service.ts` and `audit.module.ts`
- [X] T029 [P] Implement `TokenService` for access JWT (15 min, claims `sub`, `role`, `tv`) and opaque 256-bit tokens with SHA-256 hashing helpers in `backend/src/auth/token.service.ts`
- [X] T030 [P] Implement `PasswordService` (bcrypt cost 12 hash/verify; policy "at least 10 characters, including letters and numbers", max 128) and `IsStrongPassword` validator in `backend/src/auth/password.service.ts`
- [X] T031 Implement pg-boss module (start/stop with app, `JobsService.send/schedule/work`, propagate `requestId` in payloads) in `backend/src/jobs/jobs.module.ts` and `backend/src/jobs/jobs.service.ts`
- [X] T032 [P] Implement outbound `MailerService` (Nodemailer SMTP from config; returns generated RFC Message-ID) and Handlebars template renderer with base layout in `backend/src/email/outbound/mailer.service.ts` and `backend/src/email/templates/layout.hbs`
- [X] T033 Implement `NotificationsService.notify(recipient, event, ticket?, data)` (create `Notification` row; skip non-essential events the user opted out of in `notification_prefs`; essential events always sent: `auth.verify_email`, `auth.password_reset`, `sla.at_risk`, `sla.breached`, `ticket.needs_reassignment` — FR-023; enqueue pg-boss `notifications.send` job with retry/backoff; store Message-ID) in `backend/src/email/notifications/notifications.service.ts` and `backend/src/email/notifications/send-notification.job.ts`, with unit test for opt-out vs essential handling in `backend/test/unit/email/notifications.service.spec.ts`
- [X] T034 [P] Implement health endpoints `/health/live` and `/health/ready` (Prisma + pg-boss checks) with `@nestjs/terminus` in `backend/src/health/health.controller.ts`
- [X] T035 Implement seed script creating initial ADM from `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` (idempotent), priorities P1 Critical, P2 High, P3 Medium, P4 Low, default team "Service Desk", default categories (Hardware, Software, Access, Network, Other), and active SLA policy (Mon–Fri 09:00–17:00; targets P1 60/240 min calendar hours, P2 240/480, P3 480/1440, P4 960/2400 business minutes), settings `ai.enabled=true`, `tickets.default_team_id=<Service Desk id>`, `tickets.auto_close_business_days=5`, `sla.at_risk_threshold=0.2`; and, only when `SEED_DEV_USERS=true` (set in `.env.example` and `docker-compose.dev.yml`), idempotently create dev staff in "Service Desk" — one TEAM_LEAD `lead@srmp.local` and two ANALYSTs `analyst1@srmp.local`, `analyst2@srmp.local` with `must_change_password=false` and a printed shared dev password — so US2 can be tested before admin screens (US7) exist, in `backend/prisma/seed.ts`
- [X] T036 Configure Swagger UI at `/api/docs` serving `specs/001-service-request-portal/contracts/openapi.yaml` (copied into image at build) in `backend/src/main.ts`
- [X] T037 [P] Generate frontend API types from OpenAPI via `openapi-typescript` into `frontend/src/api/schema.d.ts` (script `npm run gen:api -w frontend`) and create `openapi-fetch` client in `frontend/src/api/client.ts`
- [X] T038 [P] Create frontend app shell: MUI theme, `AppLayout` with role-aware navigation, React Router setup with lazy routes, TanStack Query provider, global error/toast handler reading Problem Details, in `frontend/src/App.tsx`, `frontend/src/routes.tsx`, `frontend/src/components/layout/AppLayout.tsx`, `frontend/src/lib/problem.ts`

**Checkpoint**: Foundation ready — user story implementation can begin

---

## Phase 3: User Story 1 - Sign in and raise a service request (Priority: P1) 🎯 MVP

**Goal**: Requesters self-register (email verification), sign in with DB-stored credentials, create tickets with attachments, view/comment on their own tickets.

**Independent Test**: Register → verify via Mailhog → sign in → submit request → sign out/in → request visible in "My Requests" with status `New`; other requesters' tickets denied; 5 bad passwords lock account (quickstart V1).

### Tests for User Story 1 (write first, must fail) ⚠️

- [X] T039 [P] [US1] Contract tests for `POST /auth/register` (202 identical for new/existing email; 400 on weak password), `POST /auth/verify-email` (204; 400 expired/used), `POST /auth/resend-verification` (202 always; new link works and the previous link returns 400), `POST /auth/login` (200 + `Set-Cookie srmp_rt` HttpOnly SameSite=Strict Path=/api/v1/auth; 401; 423 when locked; PENDING_VERIFICATION → 401), `POST /auth/refresh` (requires `X-Requested-With`; rotation; reuse revokes family → 401), `POST /auth/logout` (204), `POST /auth/forgot-password` (202 always), `POST /auth/reset-password` (204; sessions revoked) in `backend/test/contract/auth.contract-spec.ts`
- [X] T040 [P] [US1] Contract tests for `GET/PATCH /me` and `POST /me/password` (wrong current → 400; success revokes other sessions; clears `mustChangePassword`; afterwards previously blocked endpoints such as `GET /tickets` succeed) in `backend/test/contract/me.contract-spec.ts`
- [X] T041 [P] [US1] Contract tests for `POST /tickets` (multipart; 201 with `reference` matching `^SR-\d{6}$`, status `NEW`; 400 title >200 / description >20000; >5 files → 400; file >10 MB → 413; disallowed MIME → 400), `GET /tickets` (REQ sees only own), `GET /tickets/{id}` (by uuid or reference; other requester → 403 AND an `access.denied` audit entry is written — FR-010; INTERNAL comments omitted for REQ; ticket created without category is assigned the default team), `GET /lookups`, `POST /tickets/{id}/comments` (REQ forced PUBLIC), `GET /attachments/{id}` (authorized stream; other requester → 403) in `backend/test/contract/tickets-requester.contract-spec.ts`
- [X] T042 [P] [US1] Unit tests for `AuthService` lockout ("5 consecutive failed sign-in attempts" → `locked_until` = now + 15 min; success resets count), refresh rotation/reuse detection, idle (24h) and absolute (7 days) expiry in `backend/test/unit/auth/auth.service.spec.ts`
- [X] T043 [P] [US1] Unit tests for `TicketAccessPolicy` (REQ own only; ANL team queue + assigned; TL whole team; ADM all) in `backend/test/unit/tickets/ticket-access.policy.spec.ts`
- [X] T044 [P] [US1] Frontend component tests for Login, Register, and CreateTicket forms (validation messages, submit, server Problem Details shown) in `frontend/tests/auth/login.test.tsx`, `frontend/tests/auth/register.test.tsx`, `frontend/tests/tickets/create-ticket.test.tsx`
- [X] T045 [P] [US1] Playwright spec for quickstart V1 (register, verify link from Mailhog, sign in, create ticket with attachment, lockout, cross-requester denial) in `e2e/tests/us1-requester.spec.ts`

### Implementation for User Story 1

- [X] T046 [US1] Extend `backend/prisma/schema.prisma` with enums `TicketStatus` (`NEW`, `ASSIGNED`, `IN_PROGRESS`, `PENDING_USER`, `RESOLVED`, `CLOSED`), `TicketSource` (`PORTAL`, `EMAIL`), `CommentVisibility` (`PUBLIC`, `INTERNAL`); models `Ticket` (reference "unique, `SR-` + 6-digit zero-padded from a sequence"; title "1–200 chars"; description "1–20,000 chars"; status; priority_id; category_id "nullable until triaged"; team_id required ("derived from category, else `tickets.default_team_id` setting"); needs_reassignment bool default false; requester_id; assignee_id; source; sla_policy_id; response_due_at; resolution_due_at; first_responded_at; sla_paused_at; sla_paused_seconds default 0; resolved_at; closed_at; sentiment; version int default 1), `Comment` (body "1–20,000"; visibility; source `PORTAL`/`EMAIL`/`SYSTEM`; author_id nullable for system; ai_suggestion_id nullable; immutable), `Attachment` (file_name "≤ 255"; mime_type allow-list; size_bytes "≤ 10,485,760"; storage_key; sha256; ticket_id; comment_id nullable; uploader_id); create migration `backend/prisma/migrations/0002_tickets/migration.sql` adding sequence `ticket_reference_seq`, generated `search_vector tsvector` on title+description with GIN index, trigram index on `title`, and B-tree indexes `(status)`, `(team_id, status)`, `(assignee_id, status)`, `(requester_id, created_at)`, `(category_id, created_at)`, partial `(team_id) WHERE needs_reassignment`
- [X] T047 [US1] Implement `AuthService` (register → status `PENDING_VERIFICATION` + `EMAIL_VERIFY` token 24h; verify → `ACTIVE`; resend-verification for `PENDING_VERIFICATION` users marks earlier unused `EMAIL_VERIFY` tokens used and issues a new 24h token, identical 202 for unknown/active emails; login with lockout; refresh rotation with family reuse detection; logout revokes family; forgot-password → `PASSWORD_RESET` token 1h with identical response for unknown email; reset-password increments `token_version` and revokes all refresh tokens), auditing `auth.registered`, `auth.login_succeeded`, `auth.login_failed`, `auth.locked`, `auth.password_reset` in `backend/src/auth/auth.service.ts`
- [X] T048 [US1] Implement `AuthController` for `/auth/register`, `/auth/verify-email`, `/auth/resend-verification`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/forgot-password`, `/auth/reset-password` with DTOs, cookie `srmp_rt` (`HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`), and `X-Requested-With: XMLHttpRequest` check on refresh, in `backend/src/auth/auth.controller.ts` and `backend/src/auth/dto/*.ts`
- [X] T049 [P] [US1] Create email templates `verify-email.hbs` and `password-reset.hbs` with links to `${APP_BASE_URL}/verify-email?token=` and `/reset-password?token=` in `backend/src/email/templates/`
- [X] T050 [US1] Implement `UsersService` + `MeController` for `GET/PATCH /me` (displayName "1–100 chars", notificationPrefs) and `POST /me/password` (verify current, increment `token_version`, revoke other refresh tokens, clear `must_change_password`) in `backend/src/users/users.service.ts` and `backend/src/users/me.controller.ts`
- [X] T051 [P] [US1] Implement `LookupsController` `GET /lookups` returning active categories, priorities ordered by `sort_order`, active teams in `backend/src/categories/lookups.controller.ts`
- [X] T052 [P] [US1] Implement `StorageProvider` interface and `LocalVolumeStorage` (writes under `ATTACHMENTS_DIR`, keys by uuid, streams reads) in `backend/src/attachments/storage.provider.ts` and `backend/src/attachments/local-volume.storage.ts`
- [X] T053 [US1] Implement `AttachmentsService` (max 5 files per ticket creation/comment, "≤ 10,485,760" bytes each, MIME allow-list — pdf, png, jpeg, gif, txt, csv, docx, xlsx, zip — verified by magic bytes via `file-type`, SHA-256) and `AttachmentsController` `GET /attachments/{id}` authorized via `TicketAccessPolicy` in `backend/src/attachments/attachments.service.ts` and `attachments.controller.ts`
- [X] T054 [US1] Implement `TicketAccessPolicy` (`canView`, `canComment`, `canSeeInternal`, `scopeWhere(user)` Prisma filter; every denial calls `AuditService.record('access.denied', {entityType: 'ticket', entityId})` before throwing `403` — FR-010) in `backend/src/tickets/ticket-access.policy.ts`
- [X] T055 [US1] Implement `TicketsService.create` (reference from `ticket_reference_seq` formatted `SR-%06d`; status `NEW`; team derived from category, else `tickets.default_team_id` setting (FR-009); source `PORTAL`; transactional with attachments; audit `ticket.created`), `findById` (uuid or reference), and `list` (scope filter, `q` full-text/reference, filters status/priority/category/team/assignee incl. `me`/`unassigned`/requester/createdFrom/createdTo, sort per contract, pagination) in `backend/src/tickets/tickets.service.ts`
- [X] T056 [US1] Implement `CommentsService.add` (REQ forced `PUBLIC`; staff may set `INTERNAL`; first `PUBLIC` comment by a staff user sets `tickets.first_responded_at` if null; attachments; audit `comment.added`) in `backend/src/tickets/comments.service.ts`
- [X] T057 [US1] Implement `TicketsController` for `GET /tickets`, `POST /tickets` (multipart via Multer memory storage, limit 10 MB/file, 5 files), `GET /tickets/{ticketId}` (filters INTERNAL comments for REQ), and `POST /tickets/{ticketId}/comments`, mapping to contract `TicketSummary`/`TicketDetail`/`Comment`, in `backend/src/tickets/tickets.controller.ts` and `backend/src/tickets/tickets.mapper.ts`
- [X] T058 [US1] Implement frontend `AuthProvider` (access token in memory, silent refresh on 401 and on load via `/auth/refresh`, logout, `mustChangePassword` redirect) and `RequireAuth`/`RequireRole` route guards in `frontend/src/auth/AuthProvider.tsx` and `frontend/src/auth/RequireRole.tsx`; wire refresh middleware into `frontend/src/api/client.ts`
- [X] T059 [P] [US1] Implement pages Login, Register, VerifyEmail (with "Send a new link" form for expired links calling `/auth/resend-verification`), ForgotPassword, ResetPassword, ChangePassword with React Hook Form + Zod (password ≥10 chars, letters and numbers) in `frontend/src/auth/pages/`
- [X] T060 [P] [US1] Implement CreateTicket page (title, description, category, priority P1–P4, up to 5 files with size/type pre-check, confirmation showing reference) in `frontend/src/features/tickets/CreateTicketPage.tsx` and `frontend/src/components/FileUpload.tsx`
- [X] T061 [US1] Implement My Requests list (MUI DataGrid, status/date filters, search) and TicketDetail page (status, priority, category, public comments, attachments download, comment composer; warn on unsaved changes before navigating away) in `frontend/src/features/tickets/TicketListPage.tsx` and `frontend/src/features/tickets/TicketDetailPage.tsx`
- [X] T062 [P] [US1] Implement Profile page (display name, notification preferences toggles) in `frontend/src/features/profile/ProfilePage.tsx`

**Checkpoint**: US1 is fully functional — MVP demoable (requester portal with local auth)

---

## Phase 4: User Story 2 - Triage, assign, and work tickets through the lifecycle (Priority: P1)

**Goal**: Server-enforced lifecycle `New → Assigned → In Progress → Pending User → Resolved → Closed` with assignment, internal notes, timeline, auto-close, optimistic locking.

**Independent Test**: With seeded TL and ANL, assign a `New` ticket, move it through every state to `Closed`; timeline shows each step; illegal transition → 422; concurrent edit → 409 (quickstart V2).

### Tests for User Story 2 (write first, must fail) ⚠️

- [X] T063 [P] [US2] Unit tests for `TicketLifecycleService` covering every row of the transition table in `data-model.md` (allowed actor per transition; `request_info` and `resolve` require comment; `CLOSED` terminal; there is no reassignment transition; all other transitions → `InvalidTransitionError`; `request_info` enqueues a `ticket.status_changed` notification to the requester) in `backend/test/unit/tickets/ticket-lifecycle.service.spec.ts`
- [X] T064 [P] [US2] Contract tests for `PUT /tickets/{id}/assignment` (TL any active ANL/TL in team; ANL self only via `"me"`; first assignment `NEW` → `ASSIGNED`; reassigning an `IN_PROGRESS` or `PENDING_USER` ticket keeps its status and clears `needsReassignment`; assignee outside team → 422; version mismatch → 409), `GET/POST /tickets/{id}/transitions`, `PATCH /tickets/{id}` (version required; REQ may edit title/description only while `NEW`), `GET /tickets/{id}/timeline` (REQ excludes internal events) in `backend/test/contract/tickets-lifecycle.contract-spec.ts`
- [X] T065 [P] [US2] Integration test: requester PUBLIC comment on `PENDING_USER` ticket moves it to `IN_PROGRESS`; auto-close job closes `RESOLVED` tickets after 5 business days and audits source `SYSTEM` in `backend/test/integration/lifecycle-automation.int-spec.ts`
- [X] T066 [P] [US2] Frontend component tests for queue list and ticket action bar (buttons rendered from `allowedActions`; required-comment dialog; 409 conflict banner) in `frontend/tests/tickets/ticket-actions.test.tsx`
- [X] T067 [P] [US2] Playwright spec for quickstart V2 in `e2e/tests/us2-lifecycle.spec.ts`

### Implementation for User Story 2

- [X] T068 [US2] Implement `TicketLifecycleService` with declarative transition table (from/to/action/allowed actors/side effects per `data-model.md`), `allowedActions(ticket, user)`, `apply(ticketId, action, version, comment, actor)` with optimistic lock (`UPDATE ... WHERE version = ?` → 409), setting `first_responded_at` (if null), `resolved_at`, `closed_at`, auditing `ticket.status_changed` with before/after, and on `request_info` calling `NotificationsService.notify(requester, 'ticket.status_changed', ...)` (US2 scenario 3), in `backend/src/tickets/ticket-lifecycle.service.ts`
- [X] T069 [US2] Implement `AssignmentService` (assignee "must be active ANALYST/TEAM_LEAD in team_id"; `NEW → ASSIGNED` on first assignment via `TicketLifecycleService`; reassignment allowed for TL/ADM on `ASSIGNED`, `IN_PROGRESS`, `PENDING_USER` changes only `assignee_id`, never the status, and sets `needs_reassignment = false`; audit `ticket.assigned` with before/after assignee) in `backend/src/tickets/assignment.service.ts`
- [X] T070 [US2] Add `TicketsService.update` (PATCH fields with version check; REQ title/description only while `NEW`; category change re-derives team; audit `ticket.updated`) in `backend/src/tickets/tickets.service.ts`
- [X] T071 [US2] Implement `TimelineService` merging audit entries and comments for a ticket, filtering internal notes/events for REQ, in `backend/src/tickets/timeline.service.ts`
- [X] T072 [US2] Add controller endpoints `PATCH /tickets/{id}`, `PUT /tickets/{id}/assignment`, `GET/POST /tickets/{id}/transitions`, `GET /tickets/{id}/timeline` and `allowedActions` in `TicketDetail` in `backend/src/tickets/tickets.controller.ts`
- [X] T073 [US2] Hook `CommentsService.add`: REQ PUBLIC comment on `PENDING_USER` ticket triggers lifecycle `resume` (source as comment source) in `backend/src/tickets/comments.service.ts`
- [X] T074 [US2] Implement business-day helper (uses active SLA policy business days/holidays) and hourly pg-boss job `tickets.auto-close` closing `RESOLVED` tickets older than `tickets.auto_close_business_days` (default 5) with audit source `SYSTEM` in `backend/src/jobs/auto-close.job.ts` and `backend/src/common/time/business-days.ts`
- [X] T075 [P] [US2] Implement staff Queue page with tabs "My Queue", "Team Queue", "Unassigned", and (TL/ADM only) "Needs reassignment" using `needsReassignment=true` (filters, sort by priority/due; badge on flagged rows) in `frontend/src/features/queue/QueuePage.tsx`
- [X] T076 [US2] Extend TicketDetail for staff: action bar from `allowedActions` with required-comment dialogs, assign/reassign picker (team members), internal-note toggle in composer, timeline tab, category/priority edit with version and 409 conflict banner, in `frontend/src/features/tickets/TicketDetailPage.tsx`, `frontend/src/features/tickets/TicketActions.tsx`, `frontend/src/features/tickets/Timeline.tsx`
- [X] T077 [US2] Add requester actions on `RESOLVED` tickets ("Confirm resolved" → close, "Still an issue" → reopen) in `frontend/src/features/tickets/TicketActions.tsx`

**Checkpoint**: US1 + US2 deliver the full core ticket loop

---

## Phase 5: User Story 3 - SLA tracking and breach visibility (Priority: P2)

**Goal**: Due times at creation from the active policy, pause during `Pending User`, on-track/at-risk/breached state, one-time notifications.

**Independent Test**: Short 24×7 P2 policy → ticket goes on track → at risk → breached; one notification each to ANL and TL; time in `Pending User` extends due times (quickstart V3).

### Tests for User Story 3 (write first, must fail) ⚠️

- [X] T078 [P] [US3] Unit tests for `SlaCalculator` (business-hours addition across nights, weekends, holidays, time zones/DST; `calendar_hours` targets; pause accumulation in business seconds; state rules: `PAUSED` if paused, `MET`/`BREACHED` once resolved, `BREACHED` if now > due, `AT_RISK` if remaining below the configured threshold share of target (default 0.2), else `ON_TRACK`; response target met by whichever comes first of start-work or first public staff comment) in `backend/test/unit/sla/sla-calculator.spec.ts`
- [X] T079 [P] [US3] Contract tests for `GET/POST /admin/sla-policies` and `POST /admin/sla-policies/{id}/activate` (ADM only; `resolutionMinutes ≥ responseMinutes`; `businessStart < businessEnd`; one active policy) and `sla` block in ticket responses plus `slaState` filter on `GET /tickets` in `backend/test/contract/sla.contract-spec.ts`
- [X] T080 [P] [US3] Integration test: SLA monitor job emits exactly one `AT_RISK` and one `BREACHED` notification per target (unique `sla_events`), and policy change does not alter open tickets' due times, in `backend/test/integration/sla-monitor.int-spec.ts`
- [X] T081 [P] [US3] Frontend component test for `SlaBadge` (state colours, remaining time, paused label) in `frontend/tests/components/sla-badge.test.tsx`

### Implementation for User Story 3

- [X] T082 [US3] Extend `backend/prisma/schema.prisma`: `SlaPolicy` fields (name, time_zone "IANA zone", business_days default `{1,2,3,4,5}`, business_start/business_end "start < end", holidays date[], is_active "exactly one active policy at a time", effective_from), `SlaTarget` (composite PK policy+priority, response_minutes "> 0", resolution_minutes "≥ response_minutes", calendar_hours), and `SlaEvent` (type `AT_RISK`/`BREACHED`, target `RESPONSE`/`RESOLUTION`, unique `(ticket_id, type, target)`); migration `backend/prisma/migrations/0003_sla/migration.sql` with partial unique index for single active policy and index `(resolution_due_at) WHERE status NOT IN ('RESOLVED','CLOSED')`
- [X] T083 [US3] Implement pure `SlaCalculator` (Luxon) with `addBusinessMinutes`, `businessSecondsBetween`, `computeDueTimes`, `computeState` in `backend/src/sla/sla-calculator.ts`
- [X] T084 [US3] Implement `SlaPoliciesService` + `SlaPoliciesController` (`GET/POST /admin/sla-policies`, `POST /admin/sla-policies/{id}/activate`, ADM only, audit `sla_policy.created`/`sla_policy.activated`) in `backend/src/sla/sla-policies.service.ts` and `sla-policies.controller.ts`
- [X] T085 [US3] Integrate SLA into tickets: snapshot active `sla_policy_id` and compute due times in `TicketsService.create`; pause on entry to `PENDING_USER` (`sla_paused_at`) and on exit add paused business seconds to `sla_paused_seconds` and extend due times in `TicketLifecycleService`; expose `sla` block (`state`, `responseDueAt`, `resolutionDueAt`, `firstRespondedAt`, `remainingSeconds`) and `slaState` list filter, in `backend/src/tickets/tickets.service.ts`, `backend/src/tickets/ticket-lifecycle.service.ts`, `backend/src/tickets/tickets.mapper.ts`
- [X] T086 [US3] Implement every-minute pg-boss job `sla.monitor` that finds open tickets crossing at-risk (threshold from `sla.at_risk_threshold`, default 0.2) or breach, inserts `SlaEvent` (unique guard), and notifies assignee and team TLs once, with templates `sla-at-risk.hbs` and `sla-breached.hbs`, in `backend/src/sla/sla-monitor.job.ts` and `backend/src/email/templates/`
- [X] T087 [P] [US3] Implement `SlaBadge` component and add SLA columns/sorting to queue and ticket lists, due times on ticket detail, in `frontend/src/components/SlaBadge.tsx`, `frontend/src/features/queue/QueuePage.tsx`, `frontend/src/features/tickets/TicketDetailPage.tsx`
- [X] T088 [P] [US3] Implement Admin SLA Policies page (list, create new version with per-priority targets, business hours, holidays, time zone, activate) in `frontend/src/features/admin/SlaPoliciesPage.tsx`

**Checkpoint**: SLA visible and enforced on all tickets

---

## Phase 6: User Story 4 - Email-based ticket intake and notifications (Priority: P2)

**Goal**: Tickets from emails to the support mailbox, replies threaded as comments, idempotent processing, event notifications.

**Independent Test**: Send email to `support@srmp.local` via Mailhog SMTP → ticket within 2 min; reply → comment; resend same Message-ID → no duplicate; unknown sender → "please register" reply (quickstart V4).

### Tests for User Story 4 (write first, must fail) ⚠️

- [X] T089 [P] [US4] Unit tests for `IntakeProcessor` (known sender → ticket, title = subject or default "(no subject)" when empty, body → description; `[SR-000123]` subject token or `In-Reply-To`/`References` matching stored outbound Message-IDs → comment; unknown sender → `REJECTED_UNKNOWN_SENDER` + invitation reply; duplicate Message-ID → `DUPLICATE`; fallback idempotency key SHA-256 of raw source) in `backend/test/unit/email/intake-processor.spec.ts`
- [X] T090 [P] [US4] Integration test against a Mailhog container: send via SMTP, run intake job, assert ticket/comment/notification rows and Mailhog messages, in `backend/test/integration/email-intake.int-spec.ts`
- [X] T091 [P] [US4] Contract test for `GET /admin/inbound-emails` (ADM only, paginated) in `backend/test/contract/inbound-emails.contract-spec.ts`
- [X] T092 [P] [US4] Playwright spec for quickstart V4 using `npm run dev:send-email` and Mailhog API in `e2e/tests/us4-email.spec.ts`

### Implementation for User Story 4

- [X] T093 [US4] Add enum `InboundEmailResult` (`TICKET_CREATED`, `COMMENT_ADDED`, `REJECTED_UNKNOWN_SENDER`, `REJECTED_INVALID`, `DUPLICATE`) and model `InboundEmail` (message_id "unique", from_address, subject, received_at, result, ticket_id, comment_id, error) to `backend/prisma/schema.prisma`; migration `backend/prisma/migrations/0004_inbound_email/migration.sql`
- [X] T094 [P] [US4] Define `InboundMailSource` interface (`fetchNew(): RawMessage[]`, `ack(id)`) and implement `MailhogApiSource` (search `kind=to&query=<SUPPORT_ADDRESS>` via `MAILHOG_API_URL`, delete processed messages) in `backend/src/email/inbound/inbound-mail-source.ts` and `backend/src/email/inbound/mailhog-api.source.ts`
- [X] T095 [P] [US4] Implement `ImapSource` stub adapter using `imapflow` (selected when `INBOUND_SOURCE=imap`) in `backend/src/email/inbound/imap.source.ts`
- [X] T096 [US4] Implement `IntakeProcessor` (parse with `mailparser`, idempotency via `inbound_emails.message_id`, sender lookup, create ticket via `TicketsService.create` with source `EMAIL`, no category, routed to `tickets.default_team_id` (FR-009), and attachments via `AttachmentsService`, or add comment via `CommentsService.add` with source `EMAIL`, unknown-sender invitation email with template `register-invite.hbs`, audit source `EMAIL`) in `backend/src/email/inbound/intake.processor.ts`
- [X] T097 [US4] Register pg-boss job `email.intake` running every 30 seconds (singleton) in `backend/src/email/inbound/intake.job.ts`
- [X] T098 [US4] Emit notifications for `ticket.created` (requester), `ticket.assigned` (assignee), `ticket.status_changed` (requester), `comment.public_added` (requester or assignee) from tickets services; outbound subject contains `[SR-xxxxxx]` and Message-ID stored for threading; templates `ticket-created.hbs`, `ticket-assigned.hbs`, `ticket-status-changed.hbs`, `comment-added.hbs` in `backend/src/email/notifications/ticket-events.listener.ts` and `backend/src/email/templates/`
- [X] T099 [US4] Implement `InboundEmailsController` `GET /admin/inbound-emails` (ADM) in `backend/src/email/inbound/inbound-emails.controller.ts`
- [X] T100 [P] [US4] Implement dev helper `scripts/send-test-email.ts` (args `--from --to --subject --body [--in-reply-to] [--message-id]`, SMTP `localhost:1025`) wired to root script `dev:send-email`
- [X] T101 [P] [US4] Implement Admin Email Log page in `frontend/src/features/admin/EmailLogPage.tsx`

**Checkpoint**: Email channel fully operational alongside the portal

---

## Phase 7: User Story 5 - Dashboards and reports (Priority: P2)

**Goal**: Open Tickets, SLA Compliance, Trends, Team Performance, Category Analysis dashboards for TL/ADM; personal summary for ANL; CSV export.

**Independent Test**: With demo data, each dashboard's totals match the filtered ticket list; CSV matches; REQ denied (quickstart V5).

### Tests for User Story 5 (write first, must fail) ⚠️

- [X] T102 [P] [US5] Contract tests for `GET /reports/{report}` for all five reports (TL scoped to own team; ADM all; REQ/ANL → 403; filters from/to/teamId/categoryId/priority/granularity), `GET /reports/{report}/export` (`text/csv`), and `GET /me/summary` (ANL/TL) in `backend/test/contract/reports.contract-spec.ts`
- [X] T103 [P] [US5] Integration test asserting Open Tickets totals equal `GET /tickets` totals for identical filters and SLA compliance percentage matches a hand-computed fixture in `backend/test/integration/reports-accuracy.int-spec.ts`
- [X] T104 [P] [US5] Frontend component tests for dashboard filter bar and chart rendering with MSW fixtures in `frontend/tests/dashboards/dashboards.test.tsx`

### Implementation for User Story 5

- [X] T105 [US5] Implement demo seed (3 teams, 2 TLs, 8 ANLs, 30 REQs, ~200 tickets across all statuses/priorities/categories over 90 days with SLA outcomes) printing credentials, in `backend/prisma/seed-demo.ts`
- [X] T106 [US5] Implement `ReportsService` with SQL aggregates via `$queryRaw` for `open-tickets` (by status/priority/assignee), `sla-compliance` (% response and resolution met), `trends` (created vs resolved per day/week/month), `team-performance` (per analyst: resolved, avg resolution time, SLA %), `category-analysis` (volume, avg resolution, breach rate) returning `ReportResult`, plus `personalSummary(user)`, in `backend/src/reports/reports.service.ts`; add migration `backend/prisma/migrations/0005_report_indexes/migration.sql` if additional indexes are needed
- [X] T107 [US5] Implement `ReportsController` (`GET /reports/{report}`, `GET /reports/{report}/export` streaming CSV with same filters, TL/ADM, TL forced to own team) and `GET /me/summary` (ANL/TL) in `backend/src/reports/reports.controller.ts` and `backend/src/users/me.controller.ts`
- [X] T108 [P] [US5] Implement shared `DashboardFilters` (date range, team, category, priority; synced to URL query) and `ExportCsvButton` in `frontend/src/features/dashboards/DashboardFilters.tsx` and `frontend/src/features/dashboards/ExportCsvButton.tsx`
- [X] T109 [US5] Implement five dashboard pages with Recharts (KPI tiles, bar/line/stacked charts, tables) in `frontend/src/features/dashboards/{OpenTicketsPage,SlaCompliancePage,TrendsPage,TeamPerformancePage,CategoryAnalysisPage}.tsx` and route them under `RequireRole(['TEAM_LEAD','ADMIN'])`
- [X] T110 [P] [US5] Implement analyst Home/personal summary widget (open assigned, at risk, breached, resolved last 30 days, SLA %) in `frontend/src/features/dashboards/PersonalSummary.tsx`

**Checkpoint**: Management reporting available

---

## Phase 8: User Story 7 - Administration and audit (Priority: P2)

**Goal**: ADM manages users/roles/teams/categories/settings and searches the immutable audit log.

**Independent Test**: As ADM create a user (forced password change), deactivate a user (sessions end, tickets flagged), add a category, change SLA, and find all actions in the audit log (quickstart V7).

### Tests for User Story 7 (write first, must fail) ⚠️

- [X] T111 [P] [US7] Contract tests for `GET/POST /admin/users` (409 duplicate email; ANALYST/TEAM_LEAD require teamId), `PATCH /admin/users/{id}` (deactivate increments `token_version`, revokes refresh tokens), `POST /admin/users/{id}/reset-password`, `GET/POST /admin/teams`, `PATCH /admin/teams/{id}`, `GET/POST /admin/categories`, `PATCH /admin/categories/{id}`, `GET/PATCH /admin/settings` (`slaAtRiskThreshold` 0.05–0.9; `autoCloseBusinessDays` ≥ 1; `defaultTeamId` must reference an active team, else 400); non-ADM → 403 and audited, in `backend/test/contract/admin.contract-spec.ts`
- [X] T112 [P] [US7] Contract tests for `GET /audit` (ADM only; filters entityType, entityId, actorId, action, from, to; pagination) in `backend/test/contract/audit.contract-spec.ts`
- [X] T113 [P] [US7] Integration test: deactivating an ANL with open tickets keeps each ticket's status and assignee, sets `needs_reassignment = true`, sends one essential `ticket.needs_reassignment` notification to the team's TLs, blocks sign-in and revokes sessions; reassigning a flagged ticket clears the flag, in `backend/test/integration/user-deactivation.int-spec.ts`
- [X] T114 [P] [US7] Playwright spec for quickstart V7 in `e2e/tests/us7-admin.spec.ts`

### Implementation for User Story 7

- [X] T115 [US7] Implement `AdminUsersService` + `AdminUsersController` (list/search/filter; create with temporary password and `must_change_password = true`, status `ACTIVE`; edit role/team enforcing team rules; deactivate → increment `token_version`, revoke refresh tokens, set `needs_reassignment = true` on their open tickets (status and assignee unchanged) and send `ticket.needs_reassignment` to the team's TLs via `NotificationsService` with template `needs-reassignment.hbs`; reactivate; reset password → `must_change_password = true` + revoke sessions; audit all with before/after) in `backend/src/users/admin-users.service.ts` and `backend/src/users/admin-users.controller.ts`
- [X] T116 [P] [US7] Implement `TeamsService`/`TeamsController` (`/admin/teams`, name "unique, 1–80") in `backend/src/teams/`
- [X] T117 [P] [US7] Implement `CategoriesService`/`CategoriesController` (`/admin/categories`, name "unique per team, 1–80"; inactive categories excluded from lookups) in `backend/src/categories/`
- [X] T118 [P] [US7] Implement `SettingsService`/`SettingsController` (`/admin/settings` mapping `aiEnabled`, `supportAddress`, `defaultTeamId` (must reference an active team; deactivating the default team is rejected), `autoCloseBusinessDays`, `slaAtRiskThreshold` to `system_settings` keys; cached with invalidation) in `backend/src/settings/`
- [X] T119 [US7] Implement `AuditController` `GET /audit` (ADM, filters, paginated, read-only) in `backend/src/audit/audit.controller.ts`
- [X] T120 [P] [US7] Implement Admin Users page (DataGrid, create/edit dialogs, deactivate/reactivate, reset password) in `frontend/src/features/admin/UsersPage.tsx`
- [X] T121 [P] [US7] Implement Admin Teams and Categories pages in `frontend/src/features/admin/TeamsPage.tsx` and `frontend/src/features/admin/CategoriesPage.tsx`
- [X] T122 [P] [US7] Implement Admin Settings page in `frontend/src/features/admin/SettingsPage.tsx`
- [X] T123 [P] [US7] Implement Audit Log page (filters, before/after diff view) in `frontend/src/features/admin/AuditLogPage.tsx`

**Checkpoint**: Platform operable by administrators with full auditability

---

## Phase 9: User Story 6 - AI-assisted ticket handling (Priority: P3)

**Goal**: Advisory category suggestion, summary, reply draft, sentiment, similar tickets — all reviewable; system fully functional without AI.

**Independent Test**: New ticket shows category suggestion and summary; draft reply only sent on explicit Send; similar tickets ≤ 5; AI disabled → all non-AI flows pass and panel shows "Suggestions unavailable" (quickstart V6).

### Tests for User Story 6 (write first, must fail) ⚠️

- [X] T124 [P] [US6] Unit tests for `AiSuggestionService` (category restricted to active category IDs; unknown/inactive → `DISCARDED`; summary only when description > 500 words; accept CATEGORY applies change via `TicketsService.update` with audit source `AI_SUGGESTED`; `NullAiProvider` returns unavailable without throwing) in `backend/test/unit/ai/ai-suggestion.service.spec.ts`
- [X] T125 [P] [US6] Contract tests for `GET /tickets/{id}/ai/suggestions` (`aiAvailable=false` when disabled), `POST /tickets/{id}/ai/reply-draft` (201; 503 when unavailable), `GET /tickets/{id}/ai/similar` (≤ 5, only tickets visible to caller), `POST /ai/suggestions/{id}/review` (staff only; REQ → 403) in `backend/test/contract/ai.contract-spec.ts`
- [X] T126 [P] [US6] Integration test running full US1/US2 flows with `ai.enabled=false` and with a provider that times out, asserting no failures (FR-030), in `backend/test/integration/ai-degradation.int-spec.ts`
- [X] T127 [P] [US6] Frontend component tests for AI panel (accept/edit/ignore, draft inserted into composer but not sent, unavailable state) in `frontend/tests/ai/ai-panel.test.tsx`

### Implementation for User Story 6

- [X] T128 [US6] Add enums `AiSuggestionType` (`CATEGORY`, `SUMMARY`, `REPLY_DRAFT`, `SENTIMENT`, `SIMILAR`), `AiSuggestionOutcome` (`PENDING`, `ACCEPTED`, `EDITED`, `IGNORED`, `DISCARDED`), model `AiSuggestion` (content jsonb, model, prompt_version, outcome, reviewed_by, reviewed_at), and `Ticket.embedding vector(1536)` with HNSW index to `backend/prisma/schema.prisma`; migration `backend/prisma/migrations/0006_ai/migration.sql`
- [X] T129 [P] [US6] Define `AiProvider` interface (`classify`, `summarize`, `draftReply`, `sentiment`, `embed`; 10s timeout, 2 retries) and implement `NullAiProvider` in `backend/src/ai/ai-provider.ts` and `backend/src/ai/null-ai.provider.ts`
- [X] T130 [US6] Implement `AzureOpenAiProvider` using `openai` SDK `AzureOpenAI` client (chat deployment with JSON-schema structured output for category `{categoryId, confidence}` and sentiment `{label: positive|neutral|negative, score}`; embeddings deployment, 1536 dims); provider selected when credentials present and `ai.enabled` true, in `backend/src/ai/azure-openai.provider.ts` and `backend/src/ai/ai.module.ts`
- [X] T131 [P] [US6] Create versioned prompt files `classify.v1.md`, `summarize.v1.md`, `reply-draft.v1.md`, `sentiment.v1.md` with exported `PROMPT_VERSION` constants; inputs limited to ticket title, description, public comments (no emails or credentials), in `backend/src/ai/prompts/`
- [X] T132 [US6] Implement `AiSuggestionService` (create/store suggestions, `review(outcome, editedValue)` applying accepted/edited category through `TicketsService.update` with audit source `AI_SUGGESTED`, discard stale categories) in `backend/src/ai/ai-suggestion.service.ts`
- [X] T133 [US6] Implement pg-boss job `ai.enrich-ticket` triggered on ticket creation (category, summary if > 500 words, sentiment, embedding; copies the sentiment label `positive`/`neutral`/`negative` onto `tickets.sentiment`) — failures logged and swallowed — in `backend/src/ai/enrich-ticket.job.ts`
- [X] T134 [US6] Implement `SimilarTicketsService` (pgvector cosine search over `RESOLVED`/`CLOSED` tickets within caller scope, top 5; fallback to full-text `ts_rank` when no embedding) in `backend/src/ai/similar-tickets.service.ts`
- [X] T135 [US6] Implement `AiController` (`GET /tickets/{id}/ai/suggestions`, `POST /tickets/{id}/ai/reply-draft`, `GET /tickets/{id}/ai/similar`, `POST /ai/suggestions/{id}/review`; roles ANL/TL/ADM) and set `Comment.ai_suggestion_id` when a staff comment is sent from a draft, in `backend/src/ai/ai.controller.ts` and `backend/src/tickets/comments.service.ts`
- [X] T136 [US6] Implement frontend AI side panel (category suggestion with confidence + Accept/Change/Ignore, summary, sentiment chip, "Draft reply" inserting into composer, Similar tickets list, "Suggestions unavailable" state) in `frontend/src/features/ai/AiPanel.tsx` and integrate into `frontend/src/features/tickets/TicketDetailPage.tsx`
- [X] T137 [US6] Show "AI-suggested, accepted by <name>" entries in timeline in `frontend/src/features/tickets/Timeline.tsx`

**Checkpoint**: All user stories independently functional

---

## Phase 10: Polish & Cross-Cutting Concerns

- [X] T138 [P] Write root `README.md` (overview, prerequisites, `docker compose up`, URLs, default admin, running tests, troubleshooting) linking to `specs/001-service-request-portal/quickstart.md`
- [X] T139 [P] Add contract-drift check: CI script `scripts/check-contract.ts` asserting every path/method in `contracts/openapi.yaml` has a matching Nest route and vice versa
- [X] T140 [P] Accessibility pass (labels, keyboard navigation, colour contrast for SLA badges, focus management in dialogs) across `frontend/src/` with `@axe-core/playwright` checks, plus a tablet-width (768×1024) viewport run of the requester and queue pages verifying no horizontal scrolling and usable controls, in `e2e/tests/a11y.spec.ts`
- [X] T141 [P] Authorization matrix test (SC-008): enumerate every path+method in `specs/001-service-request-portal/contracts/openapi.yaml`, call each as REQ, ANL, TL, ADM, and anonymous against fixture data (own vs. other requester's ticket, own vs. other team), and assert the expected allow/deny from a declarative matrix `backend/test/contract/authz-matrix.ts`; any endpoint missing from the matrix fails the test, in `backend/test/contract/authz-matrix.contract-spec.ts`
- [X] T142 Performance validation: k6 or autocannon script `scripts/perf/ticket-list.js` seeding 50,000 tickets and asserting p95 < 2 s for ticket list, detail, and dashboards at 50 concurrent users (SC-002); add indexes if needed
- [X] T143 [P] Security hardening: `helmet` headers, CORS restricted to `APP_BASE_URL`, rate limiting on `/auth/*` via `@nestjs/throttler`, verify no secrets in logs, in `backend/src/main.ts` and `backend/src/app.module.ts`
- [X] T144 [P] Playwright spec for quickstart V8 (health ready/unready, `x-request-id` correlation) in `e2e/tests/v8-health.spec.ts`
- [X] T145 Add root `scripts/verify.sh` running lint, typecheck, all tests, and `prisma migrate reset --force` on a fresh DB (constitution quality gate)
- [X] T146 Run full [quickstart.md](quickstart.md) V1–V8 manually on a clean `docker compose up` and record results in `specs/001-service-request-portal/checklists/quickstart-results.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies
- **Foundational (Phase 2)**: Depends on Setup — BLOCKS all user stories
- **US1 (Phase 3)**: Depends on Foundational
- **US2 (Phase 4)**: Depends on US1 (tickets, comments, access policy)
- **US3 (Phase 5)**: Depends on US1; integrates with US2 lifecycle for pause/resume (T085)
- **US4 (Phase 6)**: Depends on US1 (and Foundational `NotificationsService`, T033)
- **US5 (Phase 7)**: Depends on US1, US2, US3 (needs lifecycle and SLA data)
- **US7 (Phase 8)**: Depends on Foundational + US1; T115 deactivation flow touches US2 assignment
- **US6 (Phase 9)**: Depends on US1 + US2 (suggestions applied via ticket update)
- **Polish (Phase 10)**: Depends on all desired stories

### Story Completion Order (graph)

```text
Setup → Foundational → US1 ─┬─► US2 ─┬─► US3 ─┬─► US5
                            │        │        └─► US4
                            │        └─► US6
                            └─► US7
```

### Within Each User Story

- Tests written first and confirmed FAILING
- Schema/migration → services → controllers → frontend
- Story checkpoint validated before moving on

### Parallel Opportunities

- Setup: T003–T007, T009–T012 in parallel after T001–T002
- Foundational tests T013–T016 in parallel; T022–T025, T029–T030, T032, T034, T037–T038 in parallel; T033 after T031–T032
- Each story's test tasks (marked [P]) in parallel
- After US2: US3, US4, US6, and US7 can proceed in parallel by different developers
- Frontend [P] tasks run in parallel with backend services once contracts are generated (T037)

---

## Parallel Example: User Story 1

```bash
# Tests first (all parallel):
Task: "T039 Contract tests for auth endpoints in backend/test/contract/auth.contract-spec.ts"
Task: "T041 Contract tests for requester ticket endpoints in backend/test/contract/tickets-requester.contract-spec.ts"
Task: "T042 Unit tests for AuthService in backend/test/unit/auth/auth.service.spec.ts"
Task: "T043 Unit tests for TicketAccessPolicy in backend/test/unit/tickets/ticket-access.policy.spec.ts"
Task: "T044 Frontend form tests in frontend/tests/"

# Then independent building blocks in parallel:
Task: "T049 Email templates in backend/src/email/templates/"
Task: "T051 LookupsController in backend/src/categories/lookups.controller.ts"
Task: "T052 StorageProvider in backend/src/attachments/"
Task: "T059 Auth pages in frontend/src/auth/pages/"
Task: "T060 CreateTicket page in frontend/src/features/tickets/CreateTicketPage.tsx"
```

## Parallel Example: User Story 7

```bash
Task: "T116 Teams admin in backend/src/teams/"
Task: "T117 Categories admin in backend/src/categories/"
Task: "T118 Settings in backend/src/settings/"
Task: "T120 Users page in frontend/src/features/admin/UsersPage.tsx"
Task: "T123 Audit log page in frontend/src/features/admin/AuditLogPage.tsx"
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1 Setup → Phase 2 Foundational
2. Phase 3 US1 → **STOP and VALIDATE** with quickstart V1
3. Demo: requesters can register, sign in with local DB credentials, and raise tickets

### Incremental Delivery

1. MVP (US1) → 2. US2 core loop (first truly usable release for support staff) →
3. US3 SLA → 4. US4 email → 5. US5 dashboards → 6. US7 admin UI → 7. US6 AI
Each increment passes its own tests and quickstart scenario without breaking earlier ones.

### Parallel Team Strategy

After US2: Dev A → US3 then US5; Dev B → US7; Dev C → US4 then US6.

---

## Notes

- [P] = different files, no dependency on incomplete tasks
- Every endpoint's contract test covers success, validation failure, and authorization failure (Principle III)
- Every state-changing service call writes an audit entry (Principle I)
- Commit after each task or logical group; stop at any checkpoint to validate independently
