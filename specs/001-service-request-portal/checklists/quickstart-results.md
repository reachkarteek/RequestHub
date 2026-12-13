# Quickstart Validation Results

**Feature**: 001-service-request-portal
**Date**: 2026-12-12
**Environment**: Windows 11, Docker Desktop 29.9 (Compose v5), Node 24, clean `docker compose up -d --build`
**Method**: Scenarios V1–V8 automated with Playwright (`e2e/tests`) against the running stack,
plus backend/frontend suites and a k6 load test.

## Scenario results

| Scenario | Spec | Result | Notes |
|----------|------|--------|-------|
| V1 Register, verify, sign in, raise a request | `us1-requester.spec.ts` (3 tests) | ✅ Pass | Verification link taken from Mailhog; lockout after 5 failures (423); cross-requester access denied |
| V2 Lifecycle | `us2-lifecycle.spec.ts` (2 tests) | ✅ Pass | Assign → start → request info → requester reply resumes → resolve → confirm; timeline complete; concurrent edit shows conflict warning |
| V3 SLA | backend `sla-monitor.int-spec.ts`, `sla.contract-spec.ts` | ✅ Pass | At-risk/breach notified once per target; 2 h in Pending User extends due times; policy change affects new tickets only |
| V4 Email intake | `us4-email.spec.ts` | ✅ Pass | Email → ticket within ~30 s; reply threads as comment; duplicate Message-ID logged as DUPLICATE; unknown sender invited to register |
| V5 Dashboards | backend `reports-accuracy.int-spec.ts`, `reports.contract-spec.ts`; frontend `dashboards.test.tsx` | ✅ Pass | Totals reconcile with ticket list for identical filters; CSV rows match; requesters/analysts denied |
| V6 AI assistance | backend `ai.contract-spec.ts`, `ai-degradation.int-spec.ts`; frontend `ai-panel.test.tsx` | ✅ Pass (fake provider) | Run with a deterministic fake provider — **not yet validated against a real Azure OpenAI resource** (no credentials available) |
| V7 Administration & audit | `us7-admin.spec.ts` | ✅ Pass | Forced password change at first sign-in; deactivation ends sessions and flags tickets; actions visible in audit log |
| V8 Health & observability | `v8-health.spec.ts` (3 tests, incl. destructive) | ✅ Pass | Ready 200 → 503 with PostgreSQL stopped → 200 after restart; `x-request-id` echoed and present in JSON logs |
| Accessibility & tablet width (T140) | `a11y.spec.ts` (9 tests) | ✅ Pass | No serious/critical axe (WCAG 2 A/AA) violations; keyboard sign-in; no horizontal scroll at 768×1024 |

Final run: **19 passed, 0 failed** (3.2 min, serial).

## Automated suites

| Suite | Result |
|-------|--------|
| Backend unit + contract + integration (Testcontainers PostgreSQL + Mailhog) | 278 passed / 28 suites (+ later additions, all passing) |
| Frontend component tests | 26 passed / 7 files |
| Authorization matrix (SC-008) | Every contract operation × 4 roles + anonymous matches the declared matrix |
| Contract drift check | 49 operations match implementation |
| ESLint (`--max-warnings=0`) and TypeScript | Clean |

## Performance (SC-002)

Isolated stack (`docker-compose.perf.yml`), 50,200 tickets, k6 with 50 constant virtual users for 60 s:

| View | p95 | Target |
|------|-----|--------|
| Ticket list / search | 201 ms | < 2 s |
| Ticket detail | 161 ms | < 2 s |
| Dashboards (all five) | 153 ms | < 2 s |

9,342 requests, 0 failures, 100% checks passed.

## Defects found during validation (fixed)

1. Plain-text email part showed broken links (`&#x3D;` from Handlebars escaping) — added entity-decoding text conversion.
2. Recurring jobs (email intake, SLA monitor) stalled ~25 min at a time under pg-boss cron — replaced with interval timers enqueuing singleton-throttled jobs; added per-poll/per-message/SMTP timeouts and job expiry.
3. Sidebar navigation list semantics violated WCAG (links directly in `<ul>`) — wrapped in list items.

## Not validated

- Real Azure OpenAI integration (requires credentials; covered only by the fake provider).
- IMAP inbound source (stub adapter; local intake uses Mailhog).
