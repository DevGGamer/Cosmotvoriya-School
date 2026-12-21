#!/usr/bin/env bash
# Runs ON THE SERVER (called by .github/workflows/deploy.yml over SSH, or by hand):
#   bash /opt/kosmotvoria/deploy/deploy.sh <image tag = commit sha> [image prefix]
# Pulls the images of that commit, restarts the stack, waits until the API is healthy.
# Rollback = run it again with an older sha (docs/deploy/README.md).
set -euo pipefail

TAG="${1:?usage: deploy.sh <image-tag> [image-prefix]}"
APP_DIR="${APP_DIR:-/opt/kosmotvoria}"
cd "$APP_DIR"
# Scripts committed from Windows have no exec bit.
chmod +x deploy/*.sh 2>/dev/null || true

export IMAGE_TAG="$TAG"
if [ -n "${2:-}" ]; then export IMAGE_PREFIX="$2"; fi

[ -f .env ] || { echo "✖ $APP_DIR/.env is missing (see docs/deploy/README.md)"; exit 1; }
COMPOSE=(docker compose -f docker-compose.prod.yml)

echo "→ Checking configuration..."
"${COMPOSE[@]}" config -q

echo "→ Pulling images ($IMAGE_TAG)..."
"${COMPOSE[@]}" pull --quiet

# Caddyfile changed since the last deploy? Validate it in a fresh container (sees the new
# file), then recreate caddy so the bind mount is guaranteed to point at the new content.
caddy_changed=0
new_hash=$(sha256sum deploy/Caddyfile | cut -d' ' -f1)
if [ "$(cat .caddyfile.sha256 2>/dev/null || true)" != "$new_hash" ]; then
  caddy_changed=1
  echo "→ Caddyfile changed — validating..."
  "${COMPOSE[@]}" run --rm --no-deps -T caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
fi

echo "→ Starting containers..."
"${COMPOSE[@]}" up -d --remove-orphans
if [ "$caddy_changed" = 1 ]; then
  "${COMPOSE[@]}" up -d --force-recreate --no-deps caddy
  echo "$new_hash" > .caddyfile.sha256
fi

echo "→ Waiting for the API to become healthy..."
backend_id=$("${COMPOSE[@]}" ps -q backend)
status=unknown
for _ in $(seq 1 60); do
  status=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$backend_id" 2>/dev/null || echo missing)
  [ "$status" = healthy ] && break
  sleep 5
done
if [ "$status" != healthy ]; then
  echo "✖ backend is '$status' after 5 minutes. Last logs:"
  "${COMPOSE[@]}" logs --tail 80 backend || true
  exit 1
fi

echo "$(date -u +%FT%TZ) $IMAGE_TAG" >> deploy-history.log
echo "$IMAGE_TAG" > .deployed-tag

docker image prune -f >/dev/null
"${COMPOSE[@]}" ps
echo "✔ Deployed $IMAGE_TAG"
