#!/usr/bin/env bash
# Dumps the database, encrypts it to BACKUP_PUBLIC_KEY and stores it. See docs/BACKUP.md.
set -euo pipefail
source "$(dirname "$0")/database-dump.sh"
: "${MIGRATION_DATABASE_URL:?}" "${BACKUP_PUBLIC_KEY:?}" "${BACKUP_STORAGE_URL:?}" "${BACKUP_STORAGE_KEY:?}"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
printf '%s\n' "$BACKUP_PUBLIC_KEY" >"$work/public.pem"
dump_encrypted "$MIGRATION_DATABASE_URL" "$work/public.pem" "$work/dump"

# one dump for each day of the week and each month of the year, so the storage never fills up
names=("day-$(date -u +%u)")
if [ "$(date -u +%d)" = 01 ]; then names+=("month-$(date -u +%m)"); fi
for name in "${names[@]}"; do
  # the key comes from a file, so it does not show in the list of processes
  curl --fail --silent --show-error --output /dev/null --retry 3 --config - \
    --header 'content-type: application/octet-stream' --header 'x-upsert: true' \
    --data-binary "@$work/dump" "${BACKUP_STORAGE_URL%/}/$name.dump.cms" <<CONFIG
header = "authorization: Bearer $BACKUP_STORAGE_KEY"
header = "apikey: $BACKUP_STORAGE_KEY"
CONFIG
  echo "stored $name ($(stat -c %s "$work/dump") bytes)"
done
