#!/usr/bin/env bash
# Proves that a dump can be restored: dumps a database, encrypts it, decrypts it, restores it
# into an empty server, the way restore.sh does, and compares every table. The source is only read.
#   SOURCE_DATABASE_URL=... vp run restore-drill      (the local Supabase stack by default)
set -euo pipefail
source "$(dirname "$0")/database-dump.sh"
source_url=${SOURCE_DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}
port=${RESTORE_PORT:-54399}
target_url=postgresql://postgres:postgres@127.0.0.1:$port/postgres

work=$(mktemp -d)
server=
trap 'rm -rf "$work"; if [ -n "$server" ]; then docker rm -f "$server" >/dev/null; fi' EXIT

# rows of each table that is backed up, then the rules that guard our own tables
summary() {
  postgres_tool "$1" 'psql "$DATABASE" -v ON_ERROR_STOP=1 -At' <<'SQL'
select format('select %L, count(*) from %I.%I;', schemaname || '.' || tablename, schemaname, tablename)
from pg_tables
where schemaname in ('public', 'drizzle')
  or (schemaname = 'auth' and tablename in ('users', 'identities'))
order by schemaname, tablename \gexec
select 'constraints', count(*) from pg_constraint where connamespace = 'public'::regnamespace;
select 'triggers', count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid
  where c.relnamespace = 'public'::regnamespace and not t.tgisinternal;
SQL
}

summary "$source_url" >"$work/before"
if ! grep -q '^public\.profiles|[1-9]' "$work/before"; then
  echo "the source holds no profiles, so a restore would prove nothing" >&2
  exit 1
fi

# a key pair for this run only; the real private key stays offline
openssl req -x509 -newkey rsa:3072 -nodes -subj /CN=restore-drill -days 1 \
  -keyout "$work/private.pem" -out "$work/public.pem" 2>/dev/null
dump_encrypted "$source_url" "$work/public.pem" "$work/dump"
summary "$source_url" >"$work/after"
if ! cmp -s "$work/before" "$work/after"; then
  echo "the source changed during the dump; run it again when it is quiet" >&2
  exit 1
fi

server=$(docker run -d --rm -e POSTGRES_PASSWORD=postgres -p "127.0.0.1:$port:5432" "$postgres_image")
# over TCP: while it is being set up, the server listens only on its socket
for _ in $(seq 60); do
  if docker exec "$server" pg_isready -q -h 127.0.0.1; then break; fi
  sleep 0.5
done
decrypt "$work/dump" "$work/private.pem" >"$work/plain"
# a new Supabase project has its own auth tables, empty; this server gets them from the dump
postgres_tool "$target_url" 'psql "$DATABASE" -qc "create schema auth"' </dev/null
postgres_tool "$target_url" \
  'pg_restore --dbname="$DATABASE" --no-owner --no-privileges --exit-on-error --schema-only --schema=auth' \
  <"$work/plain"
restore_into "$target_url" "$work/plain"

summary "$target_url" >"$work/restored"
diff "$work/before" "$work/restored"
echo "restored $(stat -c %s "$work/dump") encrypted bytes:"
cat "$work/restored"
