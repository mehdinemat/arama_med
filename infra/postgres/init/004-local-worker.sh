#!/bin/sh
set -eu
case "$POSTGRES_DB" in arama_dev|arama_test) ;; *) exit 1 ;; esac
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -f /opt/arama/bootstrap-worker.sql
[ -n "${ARAMA_WORKER_PASSWORD:-}" ] || exit 0
for value in "$POSTGRES_PASSWORD" "$ARAMA_PROBE_PASSWORD" "$ARAMA_MIGRATOR_PASSWORD" "${ARAMA_IDENTITY_PASSWORD:-}" "${ARAMA_TENANT_PASSWORD:-}"; do
  test "$ARAMA_WORKER_PASSWORD" != "$value"
done
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\getenv worker_password ARAMA_WORKER_PASSWORD
ALTER ROLE arama_worker_runtime LOGIN PASSWORD :'worker_password';
SQL
