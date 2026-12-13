# Deploying RequestHub to another machine

RequestHub runs entirely in Docker. The target machine needs **only Docker** — Node.js, npm and
PostgreSQL are *not* required (they run inside the containers).

## 1. Prepare the target machine

| Requirement | Notes |
|---|---|
| Docker Engine 24+ with Compose v2 (Linux) or Docker Desktop (Windows/macOS) | `docker compose version` must work |
| 4 GB RAM free (8 GB recommended), 10 GB disk | PostgreSQL, backend, frontend, Mailhog |
| Port **8080** open in the firewall | The only port users need |

## 2. Copy the application

**Option A — from source (simplest).** Copy the project folder (or `git clone` it). Do **not** copy
`node_modules`, `dist` or `.env` from your machine.

```bash
# on the source machine, a clean archive without dependencies or secrets:
git archive --format=zip -o requesthub.zip HEAD          # if the project is in git
# or zip the folder, excluding node_modules/, */node_modules/, */dist/, .env
```

**Option B — prebuilt images (no build on the target, or no internet there).**

```bash
# source machine
docker compose build
docker save srmp-backend srmp-frontend pgvector/pgvector:pg16 mailhog/mailhog:v1.0.1 dpage/pgadmin4:8 -o requesthub-images.tar
# copy requesthub-images.tar + docker-compose.yml + docker-compose.prod.yml + .env.example

# target machine
docker load -i requesthub-images.tar
```

Then use `--no-build` in the commands below.

## 3. Configure `.env`

```bash
cp .env.example .env
```

Change at least these values:

| Variable | Set to |
|---|---|
| `JWT_ACCESS_SECRET` | A new random string ≥ 32 chars — e.g. `openssl rand -hex 32` |
| `POSTGRES_PASSWORD`, `APP_DB_PASSWORD` | New strong passwords — and update the matching passwords inside `DATABASE_URL` and `APP_DATABASE_URL` |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | The first administrator (used only on first start; change the password after signing in) |
| `APP_BASE_URL` | The address users will type, e.g. `http://requesthub.yourcompany.local:8080` or `http://192.168.1.50:8080` — links in emails use it |
| `SEED_DEV_USERS` | `false` |
| `AUTH_RATE_LIMIT_PER_MINUTE` | `20` |
| `COOKIE_SECURE` | `false` over plain HTTP; `true` once you serve HTTPS (step 7) |
| `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM` | Your real mail server for outgoing email (leave `mailhog` only for a test install). For Microsoft Outlook / Microsoft 365 see [docs/OUTLOOK-INTEGRATION.md](docs/OUTLOOK-INTEGRATION.md) |
| `AZURE_OPENAI_*` | Optional — leave empty to run without AI |

## 4. Start it

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
docker compose logs -f backend      # wait for "migrations applied" and "seed complete"
```

Open `APP_BASE_URL` from another computer and sign in as the seeded administrator. Database
migrations and the initial seed run automatically on every start (they are idempotent).

Health check: `curl http://localhost:8080/api/v1/health/ready` → `{"status":"ok",...}`

## 5. Back up

Data lives in two Docker volumes: `pgdata` (database) and `attachments` (uploaded files).

```bash
# database
docker compose exec -T postgres pg_dump -U srmp -d srmp -Fc > requesthub-$(date +%F).dump
# attachments
docker run --rm -v srmp_attachments:/data -v "$PWD":/backup alpine tar czf /backup/attachments-$(date +%F).tgz -C /data .
```

Restore: `docker compose exec -T postgres pg_restore -U srmp -d srmp --clean < requesthub-YYYY-MM-DD.dump`

## 6. Update to a new version

```bash
# replace the code (git pull / copy the new folder), keep .env and the volumes
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

New migrations apply automatically when the backend starts. Take a backup first.

## 7. HTTPS (recommended beyond a trusted LAN)

Put a reverse proxy in front of port 8080 — e.g. Caddy (automatic certificates):

```
requesthub.yourcompany.com {
    reverse_proxy localhost:8080
}
```

Then set `APP_BASE_URL=https://requesthub.yourcompany.com` and `COOKIE_SECURE=true`, and restart.

## Useful commands

| Task | Command |
|---|---|
| Status | `docker compose ps` |
| Logs | `docker compose logs -f backend` |
| Stop / start | `docker compose stop` / `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d` |
| Demo data (test installs only) | `docker compose exec backend node dist/prisma/seed-demo.js` |
| pgAdmin (local to the server only) | `docker compose -f docker-compose.yml -f docker-compose.prod.yml --profile admin up -d pgadmin` → http://127.0.0.1:5050 |
| Remove everything **including data** | `docker compose down -v` |

## Troubleshooting

- **Backend restarts with "Invalid environment configuration"** — a required `.env` value is missing or too short.
- **`/usr/local/bin/docker-entrypoint.sh: not found` or `^M` errors** — Windows line endings; rebuild (the Dockerfile strips them) or re-check out with `.gitattributes` in place.
- **Others can't reach the site** — open port 8080 in the firewall; use the machine's hostname/IP, not `localhost`.
- **Emails contain `localhost` links** — `APP_BASE_URL` still points at localhost.
- **Sign-in fails after changing to HTTPS** — set `COOKIE_SECURE=true` only when users actually browse over HTTPS.
- **ARM machines (Apple Silicon, some servers)** — build on the target (Option A); the Mailhog image is x86-only and runs emulated.
