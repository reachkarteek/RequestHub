# RequestHub — Service Request Management Platform

A locally hosted service-desk application: requesters raise and track requests through a web
portal or by email; support analysts and team leads work tickets through an audited lifecycle with
SLA tracking; team leads and administrators get dashboards; Azure OpenAI (optional) suggests
categories, summaries, reply drafts and similar tickets.

- **Stack:** React 19 + MUI (frontend) · NestJS 11 + Prisma (backend) · PostgreSQL 16 with
  pgvector · pg-boss jobs · Mailhog (local email) · Docker Compose
- **Specification & design:** [`specs/001-service-request-portal/`](specs/001-service-request-portal/)
  — [spec](specs/001-service-request-portal/spec.md), [plan](specs/001-service-request-portal/plan.md),
  [data model](specs/001-service-request-portal/data-model.md),
  [API contract](specs/001-service-request-portal/contracts/openapi.yaml),
  [quickstart & validation guide](specs/001-service-request-portal/quickstart.md)
- **Governance:** [`.specify/memory/constitution.md`](.specify/memory/constitution.md)

## Prerequisites

- Docker Desktop (Compose v2) with ~8 GB RAM available
- Node.js 22+ and npm (only for running tests or dev mode outside containers)
- Optional: an Azure OpenAI resource (chat + embedding deployments). Without it the app runs with
  AI features shown as "Suggestions unavailable".

## Run it

```bash
cp .env.example .env        # review JWT_ACCESS_SECRET, SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD
docker compose up -d --build
docker compose logs -f backend   # wait for "migrations applied" and "seed complete"
```

| Service | URL |
|---------|-----|
| Web app | http://localhost:8080 |
| API docs (OpenAPI UI) | http://localhost:8080/api/docs |
| Mailhog — all outgoing email lands here | http://localhost:8025 |
| pgAdmin | http://localhost:5050 |

Sign in as the seeded administrator (`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from `.env`;
defaults `admin@srmp.local` / `ChangeMe12345` — change these).

**Staff accounts for trying things out:** set `SEED_DEV_USERS=true` in `.env` (or use the dev
override below) to create `lead@srmp.local`, `analyst1@srmp.local` and `analyst2@srmp.local` with
password `SEED_DEV_PASSWORD`. For realistic dashboard data:

```bash
docker compose exec backend node dist/prisma/seed-demo.js   # prints demo credentials
```

**Email intake:** anything sent to `support@srmp.local` via Mailhog's SMTP port becomes a ticket
(registered senders) within ~30 seconds:

```bash
npm run dev:send-email -- --from requester@example.com --subject "Printer broken" --body "3rd floor printer jams"
```

**Deploying to another machine / server:** see [DEPLOYMENT.md](DEPLOYMENT.md).

**Real email with Microsoft Outlook / Microsoft 365:** see [docs/OUTLOOK-INTEGRATION.md](docs/OUTLOOK-INTEGRATION.md).

**Dev mode** (hot reload for backend and frontend):

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

## Tests and quality gates

```bash
npm install
npm run lint && npm run typecheck && npm run check:contract
npm run test -w backend    # unit + contract + integration (Testcontainers starts PostgreSQL and Mailhog)
npm run test -w frontend   # component tests (Vitest + Testing Library + MSW)
bash scripts/verify.sh     # all of the above + migrations on a fresh database
```

End-to-end (against a running stack started with `SEED_DEV_USERS=true` and a high
`AUTH_RATE_LIMIT_PER_MINUTE`, because all tests share one client IP):

```bash
npx playwright install chromium
npm run test:e2e
```

Performance check (SC-002, p95 < 2 s with 50 users and 50k tickets) on an isolated stack:

```bash
docker compose -p srmp-perf -f docker-compose.yml -f docker-compose.perf.yml up -d --build
docker compose -p srmp-perf -f docker-compose.yml -f docker-compose.perf.yml exec -T backend node dist/prisma/seed-demo.js
docker compose -p srmp-perf -f docker-compose.yml -f docker-compose.perf.yml exec -T postgres psql -U srmp -d srmp < scripts/perf/seed-50k.sql
docker run --rm -i --network srmp-perf_default -e BASE_URL=http://frontend:80 grafana/k6:0.55.0 run - < scripts/perf/ticket-list.js
docker compose -p srmp-perf -f docker-compose.yml -f docker-compose.perf.yml down -v
```

## Configuration

All settings come from environment variables (see [`.env.example`](.env.example)). Notable ones:

| Variable | Purpose |
|----------|---------|
| `DATABASE_URL` / `APP_DATABASE_URL` | Owner connection (migrations) / restricted app role. The app role cannot UPDATE or DELETE audit entries. |
| `JWT_ACCESS_SECRET` | ≥ 32 characters; signs 15-minute access tokens |
| `COOKIE_SECURE` | `true` when served over HTTPS |
| `AUTH_RATE_LIMIT_PER_MINUTE` | Requests per minute per IP to `/api/v1/auth/*` (default 20) |
| `INBOUND_SOURCE` | `mailhog` (local), `imap` (hosted, with `IMAP_*`), or `none` |
| `AZURE_OPENAI_*` | Enables AI assistance when endpoint, key and chat deployment are set |

Runtime settings (default team for uncategorized tickets, auto-close period, SLA at-risk threshold,
AI on/off) are managed in the app under **Administration → Settings**.

## Project layout

```text
backend/    NestJS API, Prisma schema + migrations, background jobs, tests
frontend/   React SPA (Vite), component tests
e2e/        Playwright specs mirroring quickstart scenarios V1–V8
scripts/    dev email sender, contract drift check, verify.sh, performance tests
specs/      Spec Kit artifacts (spec, plan, data model, contract, tasks)
```

## Troubleshooting

- **Backend restarts with "Invalid environment configuration"** — a required variable in `.env` is
  missing or too short (e.g. `JWT_ACCESS_SECRET`).
- **No verification email** — open Mailhog at http://localhost:8025; nothing is delivered externally.
- **Email sent to support but no ticket** — the sender must be a registered, verified user; check
  **Administration → Email Log** for the outcome (unknown senders get a "please register" reply).
- **HTTP 429 on sign-in** — the auth rate limit was hit; wait a minute or raise
  `AUTH_RATE_LIMIT_PER_MINUTE`.
- **Tests fail to start** — Docker must be running for Testcontainers.
