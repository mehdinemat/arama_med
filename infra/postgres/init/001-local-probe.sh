#!/bin/sh
# Runs only on a fresh synthetic dev volume; never on real data.
set -eu
case "$POSTGRES_DB" in arama_dev|arama_test) ;; *) echo "Refusing non-local database" >&2; exit 1 ;; esac
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\getenv probe_password ARAMA_PROBE_PASSWORD
\getenv db_name POSTGRES_DB
CREATE ROLE arama_probe LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'probe_password';
REVOKE ALL ON DATABASE :"db_name" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"db_name" TO arama_probe;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
ALTER ROLE arama_probe SET default_transaction_read_only = on;
SQL
