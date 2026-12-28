-- Derived from B05 schema reference; forward-only.
SET LOCAL search_path = arama, arama_ext, pg_catalog;

CREATE TABLE patient_subject (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  person_id uuid NOT NULL REFERENCES person(id),
  identity_state text NOT NULL CHECK (identity_state IN ('provisional', 'verified')),
  UNIQUE(person_id)
);


-- PatientRecord / AgeSnapshot; authorization family: record
CREATE TABLE patient_record (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  subject_id uuid NOT NULL REFERENCES patient_subject(id),
  display_name text NOT NULL,
  contact_ciphertext bytea,
  search_key text NOT NULL,
  birth_date date,
  reported_age_months integer CHECK(reported_age_months >= 0),
  age_as_of date,
  created_by uuid NOT NULL REFERENCES account(id),
  state text NOT NULL CHECK (state IN ('active', 'archived')),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
  CHECK ((reported_age_months IS NULL) = (age_as_of IS NULL)),
  CHECK(birth_date IS NULL OR reported_age_months IS NULL),
  UNIQUE(workspace_id,id,subject_id)
);
CREATE UNIQUE INDEX patient_record_current_subject ON patient_record(workspace_id,subject_id) WHERE state='active';
CREATE INDEX patient_record_search ON patient_record(workspace_id,search_key);

-- PatientSiteAccess; authorization family: record
CREATE TABLE patient_site_access (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  record_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,record_id) REFERENCES patient_record(workspace_id,id),
  site_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,site_id) REFERENCES site(workspace_id,id),
  reason text NOT NULL,
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_until timestamptz,
  CHECK(valid_until IS NULL OR valid_until > valid_from),
  revoked_at timestamptz
);


-- PatientAccessGrant; authorization family: patient_grant
CREATE TABLE patient_access_grant (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  account_id uuid NOT NULL REFERENCES account(id),
  subject_id uuid NOT NULL REFERENCES patient_subject(id),
  kind text NOT NULL CHECK (kind IN ('self', 'caregiver')),
  evidence_ref text NOT NULL,
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_until timestamptz,
  CHECK(valid_until IS NULL OR valid_until > valid_from),
  revoked_at timestamptz,
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
  UNIQUE(id,subject_id)
);


-- PatientAccessGrant explicit record scope; authorization family: patient_grant
CREATE TABLE patient_grant_scope (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  grant_id uuid NOT NULL,
  subject_id uuid NOT NULL,
  record_id uuid NOT NULL,
  action_id text NOT NULL,
  FOREIGN KEY(grant_id,subject_id) REFERENCES patient_access_grant(id,subject_id),
  FOREIGN KEY(workspace_id,record_id,subject_id) REFERENCES patient_record(workspace_id,id,subject_id),
  UNIQUE(grant_id,record_id,action_id)
);


-- ActorContext (server-issued selector; never authority); authorization family: self
CREATE TABLE actor_context (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  account_id uuid NOT NULL REFERENCES account(id),
  role text NOT NULL CHECK(role IN ('P','G','T','R','M','F','O')),
  workspace_id uuid REFERENCES workspace(id),
  membership_id uuid REFERENCES membership(id),
  site_id uuid REFERENCES site(id),
  patient_grant_id uuid REFERENCES patient_access_grant(id),
  record_id uuid REFERENCES patient_record(id),
  revoked_at timestamptz,
  FOREIGN KEY(workspace_id,membership_id) REFERENCES membership(workspace_id,id),
  FOREIGN KEY(workspace_id,site_id) REFERENCES site(workspace_id,id),
  FOREIGN KEY(workspace_id,record_id) REFERENCES patient_record(workspace_id,id),
  CHECK((role IN ('T','R','M','F') AND workspace_id IS NOT NULL AND membership_id IS NOT NULL AND patient_grant_id IS NULL AND record_id IS NULL) OR
        (role IN ('P','G') AND workspace_id IS NOT NULL AND patient_grant_id IS NOT NULL AND record_id IS NOT NULL AND membership_id IS NULL) OR
        (role='O' AND workspace_id IS NULL AND membership_id IS NULL AND site_id IS NULL AND patient_grant_id IS NULL AND record_id IS NULL))
);

-- Invitation; authorization family: invitation
CREATE TABLE invitation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid REFERENCES workspace(id),
  record_id uuid REFERENCES patient_record(id),
  issuer_id uuid NOT NULL REFERENCES account(id),
  kind text NOT NULL CHECK (kind IN ('membership', 'self_access', 'caregiver_access')),
  recipient_digest bytea NOT NULL,
  token_digest bytea NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  state text NOT NULL CHECK (state IN ('pending', 'accepted', 'revoked', 'expired')),
  consumed_at timestamptz,
  FOREIGN KEY(workspace_id,record_id) REFERENCES patient_record(workspace_id,id),
  CHECK(workspace_id IS NOT NULL),
  CHECK((kind='membership') = (record_id IS NULL))
);


-- IdentityLinkReview; authorization family: identity_review
CREATE TABLE identity_link_review (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  invitation_id uuid NOT NULL REFERENCES invitation(id),
  reviewer_id uuid REFERENCES account(id),
  state text NOT NULL CHECK (state IN ('pending', 'approved', 'rejected')),
  evidence_ref text,
  decided_at timestamptz
);


-- CareCase; authorization family: case
CREATE TABLE care_case (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  record_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,record_id) REFERENCES patient_record(workspace_id,id),
  category text NOT NULL,
  state text NOT NULL CHECK (state IN ('pending', 'active', 'closed', 'archived')),
  opened_on date NOT NULL,
  closed_on date,
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
  CHECK(closed_on IS NULL OR closed_on >= opened_on),
  UNIQUE(workspace_id,id,record_id)
);


-- CareTeamAssignment; authorization family: case
CREATE TABLE care_team_assignment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  case_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,case_id) REFERENCES care_case(workspace_id,id),
  membership_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,membership_id) REFERENCES membership(workspace_id,id),
  practitioner_id uuid NOT NULL REFERENCES practitioner_profile(id),
  actions text[] NOT NULL,
  grantor_id uuid NOT NULL REFERENCES account(id),
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_until timestamptz,
  CHECK(valid_until IS NULL OR valid_until > valid_from),
  revoked_at timestamptz
);


-- ShiftRule;

ALTER TABLE patient_subject ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_subject FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON patient_subject TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE patient_record ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_record FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON patient_record TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE patient_site_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_site_access FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON patient_site_access TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE patient_access_grant ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_access_grant FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON patient_access_grant TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE patient_grant_scope ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_grant_scope FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON patient_grant_scope TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE actor_context ENABLE ROW LEVEL SECURITY;
ALTER TABLE actor_context FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON actor_context TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE invitation ENABLE ROW LEVEL SECURITY;
ALTER TABLE invitation FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON invitation TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE identity_link_review ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity_link_review FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON identity_link_review TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE care_case ENABLE ROW LEVEL SECURITY;
ALTER TABLE care_case FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON care_case TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE care_team_assignment ENABLE ROW LEVEL SECURITY;
ALTER TABLE care_team_assignment FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON care_team_assignment TO arama_migration_owner USING (true) WITH CHECK (true);
