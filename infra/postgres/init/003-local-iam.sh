#!/bin/sh
set -eu
case "$POSTGRES_DB" in arama_dev|arama_test) ;; *) exit 1 ;; esac
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -f /opt/arama/bootstrap-iam.sql
# Explicit opt-in. Never create business runtime logins merely by booting infrastructure.
if [ -z "${ARAMA_IDENTITY_PASSWORD:-}" ] && [ -z "${ARAMA_TENANT_PASSWORD:-}" ]; then exit 0; fi
test -n "$ARAMA_IDENTITY_PASSWORD"
test -n "$ARAMA_TENANT_PASSWORD"
test "$ARAMA_IDENTITY_PASSWORD" != "$ARAMA_TENANT_PASSWORD"
for value in "$POSTGRES_PASSWORD" "$ARAMA_PROBE_PASSWORD" "$ARAMA_MIGRATOR_PASSWORD"; do
  test "$ARAMA_IDENTITY_PASSWORD" != "$value"
  test "$ARAMA_TENANT_PASSWORD" != "$value"
done
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\getenv identity_password ARAMA_IDENTITY_PASSWORD
\getenv tenant_password ARAMA_TENANT_PASSWORD
ALTER ROLE arama_identity_runtime LOGIN PASSWORD :'identity_password';
ALTER ROLE arama_tenant_runtime LOGIN PASSWORD :'tenant_password';
SQL
