-- Derived from B05 schema reference; forward-only.
SET LOCAL search_path = arama, arama_ext, pg_catalog;

CREATE TABLE domain_event (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid REFERENCES workspace(id),
  actor_account_id uuid REFERENCES account(id),
  actor_context_id uuid REFERENCES actor_context(id),
  system_actor text,
  CHECK(num_nonnulls(actor_account_id,system_actor)=1),
  event_type text NOT NULL,
  resource_id uuid NOT NULL,
  resource_revision bigint NOT NULL,
  audience_ref uuid,
  correlation_id uuid NOT NULL
);


ALTER TABLE notification ADD FOREIGN KEY(event_id) REFERENCES domain_event(id);

-- Outbox lease/job; authorization family: worker
CREATE TABLE outbox_job (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  event_id uuid NOT NULL REFERENCES domain_event(id),
  consumer text NOT NULL,
  dedupe_key text NOT NULL UNIQUE,
  state text NOT NULL CHECK (state IN ('ready', 'leased', 'done', 'dead')),
  available_at timestamptz NOT NULL,
  lease_owner text,
  lease_until timestamptz,
  attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),
  safe_error_code text,
  CHECK(state<>'leased' OR (lease_owner IS NOT NULL AND lease_until IS NOT NULL))
);
CREATE INDEX outbox_ready ON outbox_job(state,available_at,id);

-- AuditEvent; authorization family: audit
CREATE TABLE audit_event (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  actor_account_id uuid REFERENCES account(id),
  actor_context_id uuid REFERENCES actor_context(id),
  system_actor text,
  CHECK(num_nonnulls(actor_account_id,system_actor)=1),
  workspace_id uuid REFERENCES workspace(id),
  verb text NOT NULL,
  resource_id uuid,
  outcome text NOT NULL,
  safe_reason_code text,
  correlation_id uuid NOT NULL
);


-- ClientSyncCheckpoint; authorization family: self
CREATE TABLE client_sync_checkpoint (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  account_id uuid NOT NULL REFERENCES account(id),
  context_key text NOT NULL,
  device_ref text NOT NULL,
  projection_key text NOT NULL,
  cursor_digest bytea,
  policy_revision bigint NOT NULL,
  last_fetched_at timestamptz,
  UNIQUE(account_id,context_key,device_ref,projection_key)
);


-- ExportJob (P1); authorization family: export
CREATE TABLE export_job (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  requestor_id uuid NOT NULL REFERENCES account(id),
  case_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,case_id) REFERENCES care_case(workspace_id,id),
  field_allowlist text[] NOT NULL,
  state text NOT NULL CHECK (state IN ('pending', 'ready', 'rejected', 'expired')),
  attachment_id uuid REFERENCES attachment(id),
  expires_at timestamptz NOT NULL
);

ALTER TABLE domain_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE domain_event FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON domain_event TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE outbox_job ENABLE ROW LEVEL SECURITY;
ALTER TABLE outbox_job FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON outbox_job TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE audit_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_event FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON audit_event TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE client_sync_checkpoint ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_sync_checkpoint FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON client_sync_checkpoint TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE export_job ENABLE ROW LEVEL SECURITY;
ALTER TABLE export_job FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON export_job TO arama_migration_owner USING (true) WITH CHECK (true);
