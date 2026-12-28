#!/bin/sh
set -eu
case "$POSTGRES_DB" in arama_dev|arama_test) ;; *) exit 1 ;; esac
test -n "$ARAMA_MIGRATOR_PASSWORD"
test "$ARAMA_MIGRATOR_PASSWORD" != "$POSTGRES_PASSWORD"
test "$ARAMA_MIGRATOR_PASSWORD" != "$ARAMA_PROBE_PASSWORD"
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -f /opt/arama/bootstrap-migrations.sql
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\getenv migrator_password ARAMA_MIGRATOR_PASSWORD
ALTER ROLE arama_migrator LOGIN PASSWORD :'migrator_password';
SQL
