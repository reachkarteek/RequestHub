#!/usr/bin/env bash
# Constitution quality gate: lint, typecheck, contract drift, all tests, and migrations on a
# fresh database. Requires Docker (Testcontainers) and Node 22+.
#
#   bash scripts/verify.sh
set -euo pipefail
cd "$(dirname "$0")/.."

step() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }

step "Lint"
npx eslint backend/src backend/test frontend/src frontend/tests scripts e2e/tests --max-warnings=0

step "Typecheck"
npm run typecheck

step "Contract drift"
npm run check:contract

step "Prisma client"
npx prisma generate --schema backend/prisma/schema.prisma >/dev/null

step "Backend tests (unit + contract + integration; migrations applied to a fresh PostgreSQL)"
npm run test -w backend

step "Frontend tests"
npm run test -w frontend

step "Migrations on a fresh database (prisma migrate reset --force)"
CONTAINER=srmp-verify-pg-$$
docker run -d --rm --name "$CONTAINER" -e POSTGRES_USER=verify -e POSTGRES_PASSWORD=verify -e POSTGRES_DB=verify \
  -p 55432:5432 pgvector/pgvector:pg16 >/dev/null
trap 'docker stop "$CONTAINER" >/dev/null 2>&1 || true' EXIT
until docker exec "$CONTAINER" pg_isready -U verify -d verify >/dev/null 2>&1; do sleep 1; done
sleep 1
docker exec "$CONTAINER" createdb -U verify shadow
( cd backend && DATABASE_URL=postgresql://verify:verify@localhost:55432/verify npx prisma migrate reset --force --skip-seed )
( cd backend && DATABASE_URL=postgresql://verify:verify@localhost:55432/verify npx prisma migrate diff \
    --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma \
    --shadow-database-url postgresql://verify:verify@localhost:55432/shadow --exit-code ) \
  || { echo "Schema drift: migrations do not match schema.prisma"; exit 1; }

printf '\n\033[1;32mAll quality gates passed.\033[0m\n'
