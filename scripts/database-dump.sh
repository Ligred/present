# Shared by backup.sh, restore.sh and restore-drill.sh. Needs Docker and OpenSSL 3.
# shellcheck shell=bash

# the same major version as the database, whatever the machine has installed
postgres_image=postgres:17

# Runs a program of that image. The address goes through the environment, not the arguments,
# so the password in it does not show in the list of processes.
postgres_tool() {
  DATABASE=$1 docker run --rm -i --network host -e DATABASE "$postgres_image" sh -c "$2"
}

# Writes an encrypted dump: dump_encrypted <database address> <certificate file> <output file>
#
# It holds our tables, the record of migrations and the accounts, without which nobody could
# sign in to what is theirs. Of the auth server only users and identities have rows in it:
# sessions and one-time codes are of no use later and are secrets.
dump_encrypted() {
  local without
  without=$(postgres_tool "$1" 'psql "$DATABASE" -v ON_ERROR_STOP=1 -At' <<'SQL'
select string_agg(format('--exclude-table-data=auth.%s', tablename), ' ')
from pg_tables where schemaname = 'auth' and tablename not in ('users', 'identities')
SQL
  )
  postgres_tool "$1" "pg_dump \"\$DATABASE\" --format=custom --no-owner --no-privileges \
    --schema=public --schema=drizzle --schema=auth $without" |
    openssl cms -encrypt -binary -stream -aes-256-gcm -outform DER -recip "$2" -out "$3"
}

# decrypt <dump file> <private key file>, to standard output
decrypt() {
  openssl cms -decrypt -binary -inform DER -in "$1" -inkey "$2"
}

# restore_into <database address> <decrypted dump file>
#
# The target is a new Supabase project on which no migration has run: it has tables for
# accounts, which get their rows, and none of ours. The first error stops it.
restore_into() {
  local ours='--schema=public --schema=drizzle'
  postgres_tool "$1" 'psql "$DATABASE" -v ON_ERROR_STOP=1 -qc "create schema if not exists drizzle"' </dev/null
  # accounts first, and users before the ways they sign in
  local part
  for part in \
    '--data-only --schema=auth --table=users' \
    '--data-only --schema=auth --table=identities' \
    "$ours"; do
    postgres_tool "$1" "pg_restore --dbname=\"\$DATABASE\" --no-owner --no-privileges \
      --single-transaction --exit-on-error $part" <"$2"
  done
}
