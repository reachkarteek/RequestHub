#!/bin/sh
set -e
echo "Applying database migrations..."
npx prisma migrate deploy
echo "migrations applied"
node dist/prisma/app-role.js
node dist/prisma/seed.js
echo "seed complete"
exec node dist/src/main.js
