-- Explicit local admin provisioning, separate from migration and API roles.
BEGIN;
DO $$ BEGIN
 IF current_database() NOT IN ('arama_dev','arama_test') OR session_user <> 'arama_local_admin' THEN
   RAISE EXCEPTION 'Local bootstrap only';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='arama_worker_runtime') THEN
   CREATE ROLE arama_worker_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
 ELSIF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='arama_worker_runtime' AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)) THEN
   RAISE EXCEPTION 'Unexpected worker role';
 END IF;
END $$;
GRANT arama_worker TO arama_worker_runtime WITH INHERIT TRUE, SET FALSE;
COMMIT;
