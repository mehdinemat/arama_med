-- One-time admin step, synthetic local cluster only, after bootstrap-migrations.sql.
BEGIN;
DO $$ BEGIN
 IF current_database() NOT IN ('arama_dev','arama_test') OR session_user <> 'arama_local_admin' THEN
   RAISE EXCEPTION 'Local bootstrap only';
 END IF;
END $$;
CREATE ROLE arama_iam_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT arama_iam_owner TO arama_migration_owner WITH INHERIT FALSE, SET TRUE;
-- Runtime credentials are provisioned separately; no login by default.
CREATE ROLE arama_identity_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE arama_tenant_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT arama_api_identity TO arama_identity_runtime WITH INHERIT TRUE, SET FALSE;
GRANT arama_api_tenant TO arama_tenant_runtime WITH INHERIT TRUE, SET FALSE;
COMMIT;
