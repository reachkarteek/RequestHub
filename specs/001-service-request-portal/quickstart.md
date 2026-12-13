# Quickstart & Validation Guide: Service Request Management Portal

**Feature**: 001-service-request-portal

This guide proves the feature works end to end on a local machine. API details live in
[contracts/openapi.yaml](contracts/openapi.yaml); entities and the lifecycle in
[data-model.md](data-model.md).

## Prerequisites

- Docker Desktop (Compose v2), 8 GB RAM available to Docker
- Node.js 22 LTS + npm 10 (only for running tests/dev mode outside containers)
- Optional: Azure OpenAI endpoint, key, chat + embedding deployment names (AI features are
  disabled without them)

## Setup

```bash
cp .env.example .env          # set SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD, JWT secret, optional AZURE_OPENAI_*
docker compose up -d --build  # frontend, backend, postgres, pgadmin, mailhog
docker compose logs -f backend   # wait for "migrations applied" and "seed complete"
```

| Service | URL |
|---------|-----|
| Web app | http://localhost:8080 |
| API (OpenAPI UI) | http://localhost:8080/api/docs |
| Mailhog (captured email) | http://localhost:8025 |
| pgAdmin | http://localhost:5050 |

Dev staff accounts: with `SEED_DEV_USERS=true` (default in the dev override) the seed creates
`lead@srmp.local` (Team Lead) and `analyst1@srmp.local` / `analyst2@srmp.local` (Analysts) in
the "Service Desk" team; the dev password is printed in the backend log.

Optional demo data: `docker compose exec backend npm run seed:demo` (teams, staff users,
~200 tickets across states). Demo credentials are printed by the command.

## Automated checks

```bash
npm ci
npm run lint && npm run typecheck
npm run test -w backend            # unit + contract/integration (Testcontainers PostgreSQL)
npm run test -w frontend           # component tests
npm run test:e2e                   # Playwright against running compose stack
```

Expected: all suites pass; contract tests validate responses against `openapi.yaml`.

## Manual validation scenarios

Each maps to a user story in [spec.md](spec.md).

### V1 — Register, sign in, raise a request (US1)

1. Open the web app → **Register**; submit email, name, password.
2. In Mailhog, open the verification email and click the link → account active.
3. Sign in; create a ticket with title, description, category, priority P3, one attachment.
4. **Expect**: reference `SR-xxxxxx`, status `New`, due times shown; ticket in "My Requests".
5. Enter a wrong password 5 times on a separate account → **Expect** lockout message.
6. Copy another requester's ticket URL → **Expect** "access denied".

### V2 — Lifecycle (US2)

1. As Team Lead, assign the V1 ticket to an Analyst → `Assigned`.
2. As Analyst: **Start** → `In Progress`; **Request info** with a comment → `Pending User`.
3. As Requester, reply in the portal → `In Progress`.
4. As Analyst, **Resolve** with a note → `Resolved`; as Requester, **Confirm** → `Closed`.
5. **Expect**: timeline lists every step with actor and time; Requester never sees internal
   notes; an illegal action (e.g., API `POST /transitions {action:"close"}` from `In Progress`)
   returns `422`.
6. Open the same ticket in two tabs as two Analysts, edit both → second save returns a
   conflict warning.

### V3 — SLA (US3)

1. As Admin, create and activate an SLA policy with P2 response 2 min / resolution 5 min,
   24×7 calendar hours.
2. Create a P2 ticket; watch the queue: `On track` → `At risk` → `Breached`.
3. **Expect**: one at-risk and one breach email each for Analyst and Team Lead in Mailhog.
4. Put another ticket in `Pending User` for 2 minutes, then resume → due time moved by ~2 min.

### V4 — Email intake (US4)

```bash
# Send to the support mailbox via Mailhog SMTP (localhost:1025). The repo provides a helper
# script (delivered with the email-intake tasks); any SMTP client (e.g. swaks) also works.
npm run dev:send-email -- --from requester@example.com --to support@srmp.local \
  --subject "Printer broken" --body "3rd floor printer jams"
```

1. Within 2 minutes **expect** a ticket with title "Printer broken" for that requester.
2. Reply to the "ticket created" notification (keep `[SR-xxxxxx]` in subject) → comment added,
   no new ticket.
3. Re-send the identical message (same Message-ID) → no duplicate (Admin → Email log shows
   `DUPLICATE`).
4. Send from an unregistered address → no ticket; Mailhog shows a "please register" reply.

### V5 — Dashboards (US5)

1. With demo data, sign in as Team Lead → **Dashboards**.
2. Open each of Open Tickets, SLA Compliance, Trends, Team Performance, Category Analysis;
   apply date/category/priority filters.
3. **Expect**: Open Tickets totals equal the ticket list count for identical filters; CSV
   export contains the same rows. As Requester, `/dashboards` → access denied.

### V6 — AI assistance (US6) — requires Azure OpenAI settings

1. Create a ticket "Cannot connect to VPN from home" → suggested category with confidence
   appears for the Analyst; accept it → timeline shows "AI-suggested, accepted by <name>".
2. Click **Draft reply** → draft fills the editor; nothing is sent until **Send** is clicked.
3. **Similar tickets** lists ≤ 5 resolved tickets.
4. Admin → Settings → disable AI (or remove credentials and restart) → repeat V1/V2 → all
   pass; AI panel shows "Suggestions unavailable".

### V7 — Administration & audit (US7)

1. As Admin, create an Analyst with a temporary password → first sign-in forces password change.
2. Deactivate that Analyst while they hold tickets → they are signed out and cannot sign in;
   their open tickets are flagged for reassignment.
3. Add a category, change an SLA target.
4. **Audit** page: filter by actor/date → each action from V1–V7 is present with before/after.
5. Attempt (via pgAdmin as app DB user) `DELETE FROM audit_entries` → **expect** permission
   error.

### V8 — Health & observability

- `curl localhost:8080/api/v1/health/ready` → `200`; `docker compose stop postgres` → `503`.
- `docker compose logs backend` shows JSON lines with `requestId` matching the
  `x-request-id` response header.
