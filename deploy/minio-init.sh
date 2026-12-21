#!/bin/sh
# One-shot MinIO setup (service `minio-init` in docker-compose.prod.yml). Idempotent:
# safe to run on every `docker compose up`.
#   - creates the app buckets (the backend also creates missing ones at start-up)
#   - creates/updates the policy "kosmotvoria-app": full access ONLY to the app buckets
#   - creates/updates the app user MINIO_APP_USER (password = MINIO_APP_PASSWORD) and
#     attaches the policy. The backend uses this user, never the root account.
set -eu

: "${MINIO_ROOT_USER:?}" "${MINIO_ROOT_PASSWORD:?}" "${MINIO_APP_USER:?}" "${MINIO_APP_PASSWORD:?}"
MINIO_URL="${MINIO_URL:-http://minio:9000}"
BUCKETS="users courses materials submissions projects"
POLICY=kosmotvoria-app

export MC_CONFIG_DIR=/tmp/.mc
mc alias set local "$MINIO_URL" "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null

for b in $BUCKETS; do
  mc mb --ignore-existing "local/$b" >/dev/null
done

resources=""
for b in $BUCKETS; do
  resources="$resources\"arn:aws:s3:::$b\",\"arn:aws:s3:::$b/*\","
done
resources="${resources%,}"

cat > /tmp/policy.json <<JSON
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": ["s3:*"], "Resource": [$resources] },
    { "Effect": "Allow", "Action": ["s3:CreateBucket", "s3:ListAllMyBuckets"], "Resource": ["arn:aws:s3:::*"] }
  ]
}
JSON

mc admin policy create local "$POLICY" /tmp/policy.json >/dev/null   # create or replace
mc admin user add local "$MINIO_APP_USER" "$MINIO_APP_PASSWORD" >/dev/null  # create or update password

if ! out=$(mc admin policy attach local "$POLICY" --user "$MINIO_APP_USER" 2>&1); then
  case "$out" in
    *already*) ;;  # attached on a previous run
    *) echo "$out" >&2; exit 1 ;;
  esac
fi

echo "minio-init: buckets [$BUCKETS], policy $POLICY, user $MINIO_APP_USER — ok"
