-- Roles, schemas and extension are provisioned by the isolated local admin first.
DO $$ BEGIN
  IF current_user <> 'arama_migration_owner' OR session_user <> 'arama_migrator'
     OR current_setting('server_version_num')::integer NOT BETWEEN 170000 AND 179999
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname='btree_gist') THEN
    RAISE EXCEPTION 'Migration bootstrap is not ready';
  END IF;
END $$;
ALTER DEFAULT PRIVILEGES FOR ROLE arama_migration_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE TABLE arama_meta.schema_health (
  stage text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE arama_meta.migration_digest (
  name text PRIMARY KEY,
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$')
);
GRANT USAGE ON SCHEMA arama_meta TO arama_probe;
GRANT SELECT ON arama_meta.schema_health TO arama_probe;
