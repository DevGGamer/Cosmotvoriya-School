#!/usr/bin/env bash
# Nightly backup to Selectel S3 (any S3-compatible storage):
#   1) PostgreSQL: pg_dump (custom format) → s3://$BACKUP_S3_BUCKET/db/<timestamp>.dump
#      dumps older than BACKUP_KEEP_DAYS are deleted from S3; a local copy is kept 3 days
#   2) MinIO files: `mc mirror` of the app buckets → s3://$BACKUP_S3_BUCKET/files/<bucket>/
#      (a mirror of the current state; files deleted in the app stay in the backup —
#       enable versioning/lifecycle on the backup bucket if you need history)
# Settings are read from /opt/kosmotvoria/.env (BACKUP_* and MINIO_APP_*).
# Cron (as the deploy user, who is in the docker group):
#   30 3 * * * bash /opt/kosmotvoria/deploy/backup.sh >> /opt/kosmotvoria/backups/backup.log 2>&1
# Exit code ≠ 0 on any failure.
#
# Helper for restores (deploy/restore.md): run any mc command with the aliases ready —
#   deploy/backup.sh mc ls backup/<bucket>/db/        (backup = S3, app = our MinIO,
#   deploy/backup.sh mc cp backup/<bucket>/db/X.dump /backups/   /backups = ./backups)
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/kosmotvoria}"
cd "$APP_DIR"
COMPOSE=(docker compose -f docker-compose.prod.yml)

# Read KEY=value from .env without executing it (values may contain spaces/<>).
env_get() {
  local line
  line=$(grep -E "^[[:space:]]*$1=" .env | tail -n 1 || true)
  line="${line#*=}"
  line="${line%$'\r'}"
  case "$line" in
    \"*|\'*) ;;
    *) line=$(printf '%s' "$line" | sed -E 's/[[:space:]]+#.*$//') ;;  # inline comment
  esac
  line="${line#\"}"; line="${line%\"}"
  line="${line#\'}"; line="${line%\'}"
  printf '%s' "$line"
}
need() { [ -n "$2" ] || { echo "✖ $1 is not set in $APP_DIR/.env"; exit 1; }; }

S3_ENDPOINT=$(env_get BACKUP_S3_ENDPOINT); need BACKUP_S3_ENDPOINT "$S3_ENDPOINT"
S3_BUCKET=$(env_get BACKUP_S3_BUCKET);     need BACKUP_S3_BUCKET "$S3_BUCKET"
S3_KEY=$(env_get BACKUP_S3_ACCESS_KEY);    need BACKUP_S3_ACCESS_KEY "$S3_KEY"
S3_SECRET=$(env_get BACKUP_S3_SECRET_KEY); need BACKUP_S3_SECRET_KEY "$S3_SECRET"
KEEP_DAYS=$(env_get BACKUP_KEEP_DAYS); KEEP_DAYS="${KEEP_DAYS:-14}"
APP_USER=$(env_get MINIO_APP_USER); APP_USER="${APP_USER:-kosmotvoria-app}"
APP_PASS=$(env_get MINIO_APP_PASSWORD);    need MINIO_APP_PASSWORD "$APP_PASS"
MC_IMAGE=$(env_get MINIO_IMAGE); MC_IMAGE="${MC_IMAGE:-minio/minio:RELEASE.2025-09-07T16-13-09Z}"
BUCKETS="users courses materials submissions projects"

# mc reads aliases from MC_HOST_<alias>=scheme://key:secret@host. Passed to the container
# with `-e NAME` (value from this environment), so secrets never appear in `ps`.
# Use hex passwords/keys (openssl rand -hex): no URL-escaping needed.
s3_scheme="${S3_ENDPOINT%%://*}"; s3_host="${S3_ENDPOINT#*://}"; s3_host="${s3_host%/}"
export MC_HOST_backup="${s3_scheme}://${S3_KEY}:${S3_SECRET}@${s3_host}"
export MC_HOST_app="http://${APP_USER}:${APP_PASS}@minio:9000"

mkdir -p backups
STAMP=$(date -u +%Y%m%d-%H%M%S)
DUMP="backups/db-$STAMP.dump"

mc() {
  docker run --rm -i --network kosmotvoria_app \
    -e MC_HOST_backup -e MC_HOST_app -e MC_CONFIG_DIR=/tmp/.mc \
    -v "$APP_DIR/backups:/backups" \
    --entrypoint mc "$MC_IMAGE" --quiet "$@"
}

if [ "${1:-}" = mc ]; then
  shift
  mc "$@"
  exit
fi

echo "[$(date -u +%FT%TZ)] backup start"

echo "→ pg_dump"
"${COMPOSE[@]}" exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$DUMP.part"
[ -s "$DUMP.part" ] || { echo "✖ empty dump"; rm -f "$DUMP.part"; exit 1; }
mv "$DUMP.part" "$DUMP"

echo "→ upload $(du -h "$DUMP" | cut -f1) dump"
mc cp "/backups/$(basename "$DUMP")" "backup/$S3_BUCKET/db/$(basename "$DUMP")"

echo "→ mirror files"
for b in $BUCKETS; do
  mc mirror --overwrite "app/$b" "backup/$S3_BUCKET/files/$b"
done

echo "→ retention: S3 dumps > ${KEEP_DAYS}d, local dumps > 3d"
mc rm --recursive --force --older-than "${KEEP_DAYS}d" "backup/$S3_BUCKET/db/" || true
find backups -maxdepth 1 -name 'db-*.dump' -mtime +3 -delete

echo "[$(date -u +%FT%TZ)] backup ok"
