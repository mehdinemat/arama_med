-- Seed data belongs to explicitly invoked synthetic integration fixtures, not migrations.
DO $$ BEGIN
  IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='arama' AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity) <> 79
  THEN RAISE EXCEPTION 'B05 table/RLS coverage incomplete'; END IF;
END $$;
INSERT INTO arama_meta.schema_health (stage) VALUES ('B06-02');
