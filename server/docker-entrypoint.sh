#!/bin/sh
set -e

echo "→ Checking environment..."
# Loads config/env.ts: fails fast on a missing variable, and in production on a real
# domain refuses demo accounts / default secrets — BEFORE anything touches the database.
node -e "require('./dist/config/env')"

echo "→ Waiting for the database..."
n=0
until state=$(node prisma/db-state.cjs); do
  n=$((n + 1))
  if [ "$n" -ge 10 ]; then
    echo "✖ Database not reachable after $n attempts"
    exit 1
  fi
  echo "  database not ready yet — retry $n/10 in 3s..."
  sleep 3
done

if [ "$state" = "legacy" ]; then
  # Database created by the old `prisma db push` entrypoint: mark the baseline migration
  # as applied — but only if the live schema matches schema.prisma exactly.
  echo "→ Existing database without migration history — checking it matches the schema..."
  if npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --exit-code >/dev/null; then
    npx prisma migrate resolve --applied 0_init
  else
    echo "✖ The database schema differs from prisma/schema.prisma, so it cannot be baselined automatically."
    echo "  Bring it in sync once (e.g. 'npx prisma db push' against this DB after a backup), then restart."
    exit 1
  fi
fi

echo "→ Applying migrations (prisma migrate deploy)..."
npx prisma migrate deploy

echo "→ Seeding database (idempotent)..."
npx prisma db seed || echo "  seed skipped/failed (non-fatal)"

echo "→ Starting API server..."
exec node dist/index.js
