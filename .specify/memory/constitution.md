<!--
Sync Impact Report
==================
Version change: (unversioned template) → 1.0.0
Bump rationale: Initial ratification; all placeholders replaced with project-specific governance.

Modified principles (template slot → adopted title):
  - [PRINCIPLE_1_NAME] → I. Auditable Ticket Lifecycle
  - [PRINCIPLE_2_NAME] → II. Secure by Default (Auth & RBAC)
  - [PRINCIPLE_3_NAME] → III. Test-First & Contract-Verified (NON-NEGOTIABLE)
  - [PRINCIPLE_4_NAME] → IV. SLA as a First-Class Concern
  - [PRINCIPLE_5_NAME] → V. AI-Assisted, Human-Accountable
Added principles:
  - VI. Container-Native & AKS-Ready
  - VII. Observability & Simplicity
Added sections:
  - Technology & Architecture Constraints (was [SECTION_2_NAME])
  - Development Workflow & Quality Gates (was [SECTION_3_NAME])
Removed sections: none

Templates: not modified by this command (dependent templates read the constitution at runtime).

Follow-up TODOs: none. RATIFICATION_DATE set to first adoption date (2026-12-12); confirm if
the project was formally adopted on an earlier date.

Source context: "SRMP Business Requirements Document.docx" (repo root).
-->

# Service Request Management Platform (SRMP) Constitution

## Core Principles

### I. Auditable Ticket Lifecycle

- The ticket lifecycle is a single, explicit state machine:
  `New → Assigned → In Progress → Pending User → Resolved → Closed`. Any state or transition
  not defined there MUST be added via a spec and plan before implementation.
- All state transitions MUST be enforced server-side (NestJS domain/service layer); the
  frontend MUST NOT be the authority on which transitions are valid.
- Every create, update, assignment, transition, comment, and administrative action MUST write
  an append-only audit record capturing actor, timestamp (UTC), action, and before/after values.
- Audit records MUST NOT be updated or deleted through application code paths.

Rationale: Full auditability is a stated business objective; centralizing lifecycle rules
prevents drift between intake channels (email, portal) and UI.

### II. Secure by Default (Auth & RBAC)

- Authentication MUST use local PostgreSQL-backed accounts with bcrypt password hashing,
  short-lived JWT access tokens, and rotating, revocable refresh tokens.
- Every API endpoint MUST declare its authorization requirement against the roles
  Requester, Support Analyst, Team Lead, and Administrator; endpoints are deny-by-default.
- Requesters MUST only access their own tickets unless an explicit rule grants broader scope.
- Secrets (JWT keys, database credentials, Azure OpenAI keys) MUST come from environment or
  secret stores and MUST NOT be committed to the repository.
- All external input (portal forms, inbound email, API payloads) MUST be validated with DTO
  validation at the API boundary.

Rationale: The platform handles user data and operational records across multiple roles;
least privilege and validated input are non-negotiable baselines.

### III. Test-First & Contract-Verified (NON-NEGOTIABLE)

- Tests MUST be written before or alongside implementation and MUST fail before the
  implementation makes them pass.
- Every API endpoint MUST have contract/integration tests covering success, validation
  failure, and authorization failure paths.
- Lifecycle transitions, SLA calculations, and RBAC rules MUST have unit test coverage of all
  defined branches.
- Integration tests touching persistence MUST run against PostgreSQL (containerized), not an
  in-memory substitute.
- External dependencies (Azure OpenAI, SMTP/IMAP) MUST be mockable so the test suite runs
  offline and deterministically.

Rationale: Ticket state, SLA, and permissions are correctness-critical; regressions there
directly break business commitments.

### IV. SLA as a First-Class Concern

- SLA targets (response and resolution) MUST be modeled as configurable data, not hard-coded.
- All timestamps MUST be stored in UTC; SLA clocks MUST account for `Pending User` pauses as
  defined in the SLA policy configuration.
- SLA status (on track, at risk, breached) MUST be derivable from stored data so reports and
  dashboards are reproducible.
- Any feature that changes ticket timing semantics MUST state its SLA impact in its spec.

Rationale: Improving SLA compliance is a primary business objective and drives reporting.

### V. AI-Assisted, Human-Accountable

- Azure OpenAI features (categorization, summarization, response drafting, sentiment,
  similar-ticket recommendations) MUST be advisory: outputs are suggestions that a human can
  review, accept, or override.
- AI-generated content MUST NOT be sent to requesters without explicit human approval.
- The system MUST degrade gracefully: core ticket operations MUST work when Azure OpenAI is
  unavailable, slow, or disabled.
- AI calls MUST be isolated behind a dedicated service interface, with prompts versioned in
  source control, and inputs minimized to the data required for the task.
- AI suggestions applied to a ticket MUST be recorded in the audit log, including that the
  source was AI.

Rationale: AI improves throughput but must not compromise accountability, availability, or
data protection.

### VI. Container-Native & AKS-Ready

- Every runtime component (frontend, backend, PostgreSQL, pgAdmin, Mailhog) MUST run via
  Docker Compose locally with a single documented command.
- Services MUST be stateless (state lives in PostgreSQL or designated storage), configured via
  environment variables, and expose health/readiness endpoints.
- Database schema changes MUST be delivered as versioned migrations; manual schema edits are
  prohibited.
- Nothing MAY be introduced that blocks a future move to AKS (e.g., host-path coupling,
  local-only file state, hard-coded hostnames).

Rationale: Local parity today and a frictionless AKS migration tomorrow are explicit objectives.

### VII. Observability & Simplicity

- The backend MUST emit structured (JSON) logs with correlation/request IDs propagated across
  API, email processing, and AI calls.
- Errors MUST return consistent, documented API error shapes; stack traces MUST NOT leak to
  clients.
- Start with the simplest design that meets the spec (YAGNI). New services, libraries, or
  architectural layers MUST be justified in the plan's complexity tracking.

Rationale: Operability and maintainability depend on traceable behavior and avoiding
unnecessary complexity.

## Technology & Architecture Constraints

- **Frontend**: React (TypeScript). Dashboards and reports (Open Tickets, SLA Compliance,
  Trends, Team Performance, Category Analysis) MUST consume backend analytics APIs, not query
  the database directly.
- **Backend**: NestJS (TypeScript) exposing a versioned REST API documented via OpenAPI.
- **Database**: PostgreSQL is the system of record for tickets, users, SLA configuration, and
  audit logs.
- **AI**: Azure OpenAI only, accessed through the backend; the frontend MUST NOT call AI
  services directly.
- **Email**: Inbound email-to-ticket and outbound notifications MUST be testable locally via
  Mailhog; email processing MUST be idempotent (the same message never creates duplicate
  tickets).
- **Deployment**: Docker Compose for local and dev; container images MUST be suitable for AKS.
- Introducing a technology outside this stack requires a constitution amendment or a
  justified exception recorded in the feature plan.

## Development Workflow & Quality Gates

- Features follow the Spec Kit flow: specify → (clarify) → plan → tasks → implement. Plans
  MUST include a Constitution Check against every principle above.
- A change MUST NOT be merged unless: linting and type checks pass, all tests pass, new
  endpoints have contract tests, and migrations apply cleanly on a fresh database.
- Every change MUST be reviewed by at least one person other than the author (or, for a solo
  maintainer, an explicit self-review checklist against this constitution).
- Changes affecting RBAC, authentication, audit logging, or AI data handling MUST call out the
  security impact in the review description.

## Governance

- This constitution supersedes other project practices. Where guidance conflicts, this
  document wins.
- **Amendments**: Proposed via a change to `.specify/memory/constitution.md` with a Sync Impact
  Report, a rationale, and any migration plan for existing code. Amendments take effect when
  merged.
- **Versioning**: Semantic versioning. MAJOR for removing or redefining principles; MINOR for
  new principles/sections or materially expanded guidance; PATCH for clarifications and wording.
- **Compliance**: Every plan's Constitution Check and every code review MUST verify adherence.
  Violations MUST be either fixed or recorded as justified exceptions in the plan's complexity
  tracking. Compliance with this document SHOULD be reviewed at each MINOR/MAJOR release.

**Version**: 1.0.0 | **Ratified**: 2026-12-12 | **Last Amended**: 2026-12-12
