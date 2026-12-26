#!/usr/bin/env bash
# Restores a stored dump into a new Supabase project. See docs/BACKUP.md.
#   TARGET_DATABASE_URL=... scripts/restore.sh <dump file> <private key file>
set -euo pipefail
source "$(dirname "$0")/database-dump.sh"
: "${TARGET_DATABASE_URL:?}" "${1:?dump file}" "${2:?private key file}"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
decrypt "$1" "$2" >"$work/plain"
restore_into "$TARGET_DATABASE_URL" "$work/plain"
echo "restored"
