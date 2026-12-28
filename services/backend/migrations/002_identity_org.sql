-- Derived from B05 schema reference; forward-only.
SET LOCAL search_path = arama, arama_ext, pg_catalog;

CREATE TABLE person (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  display_name text NOT NULL CHECK(length(display_name) BETWEEN 1 AND 200),
  birth_date date,
  identity_state text NOT NULL CHECK (identity_state IN ('provisional', 'verified')),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0)
);


-- ContactPoint; authorization family: identity
CREATE TABLE contact_point (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  person_id uuid NOT NULL REFERENCES person(id),
  kind text NOT NULL CHECK (kind IN ('phone', 'email')),
  value_ciphertext bytea NOT NULL,
  lookup_digest bytea,
  verified_at timestamptz,
  purpose text NOT NULL,
  revoked_at timestamptz
);


-- Account; authorization family: identity
CREATE TABLE account (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  person_id uuid NOT NULL REFERENCES person(id),
  locale text NOT NULL DEFAULT 'fa',
  state text NOT NULL CHECK (state IN ('active', 'suspended', 'closed')),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0)
);
CREATE UNIQUE INDEX account_one_active_person ON account(person_id) WHERE state <> 'closed';

-- Account credential; authorization family: identity
CREATE TABLE credential (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  account_id uuid NOT NULL REFERENCES account(id),
  contact_point_id uuid NOT NULL REFERENCES contact_point(id),
  login_digest bytea NOT NULL,
  verified_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE UNIQUE INDEX credential_active_unique ON credential(login_digest) WHERE revoked_at IS NULL;

-- AuthChallenge; authorization family: identity
CREATE TABLE auth_challenge (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  recipient_digest bytea NOT NULL,
  purpose text NOT NULL,
  session_id uuid,
  factor_kind text NOT NULL DEFAULT 'sms_otp',
  verifier_digest bytea NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK(attempts >= 0),
  consumed_at timestamptz
);


-- Session; authorization family: identity
CREATE TABLE session (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  account_id uuid NOT NULL REFERENCES account(id),
  device_ref text NOT NULL,
  device_label text NOT NULL,
  access_digest bytea NOT NULL UNIQUE,
  refresh_digest bytea NOT NULL UNIQUE,
  family_id uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  refresh_expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  step_up_at timestamptz
);


ALTER TABLE auth_challenge ADD FOREIGN KEY(session_id) REFERENCES session(id);

-- Session refresh history; authorization family: identity
CREATE TABLE session_rotation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  session_id uuid NOT NULL REFERENCES session(id),
  old_refresh_digest bytea NOT NULL UNIQUE,
  used_at timestamptz NOT NULL
);


-- Workspace; authorization family: org
CREATE TABLE workspace (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL CHECK (kind IN ('clinic', 'private_practice')),
  name text NOT NULL,
  owner_account_id uuid REFERENCES account(id),
  state text NOT NULL CHECK (state IN ('active', 'suspended', 'archived')),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
  CHECK (kind <> 'private_practice' OR owner_account_id IS NOT NULL)
);


-- Site; authorization family: site
CREATE TABLE site (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  name text NOT NULL,
  timezone text NOT NULL,
  location_type text NOT NULL CHECK (location_type IN ('physical', 'online')),
  state text NOT NULL CHECK (state IN ('active', 'inactive')),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0)
);


-- Membership; authorization family: membership
CREATE TABLE membership (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  account_id uuid NOT NULL REFERENCES account(id),
  state text NOT NULL CHECK (state IN ('invited', 'active', 'revoked', 'ended')),
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_until timestamptz,
  CHECK(valid_until IS NULL OR valid_until > valid_from),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0)
);
CREATE UNIQUE INDEX membership_live ON membership(workspace_id,account_id) WHERE state IN ('invited','active');

-- MembershipScope; authorization family: membership
CREATE TABLE membership_scope (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  membership_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,membership_id) REFERENCES membership(workspace_id,id),
  site_id uuid,
  FOREIGN KEY(workspace_id,site_id) REFERENCES site(workspace_id,id),
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_until timestamptz,
  CHECK(valid_until IS NULL OR valid_until > valid_from),
  revoked_at timestamptz
);


-- PermissionGrant; authorization family: membership
CREATE TABLE permission_grant (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  membership_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,membership_id) REFERENCES membership(workspace_id,id),
  site_id uuid,
  FOREIGN KEY(workspace_id,site_id) REFERENCES site(workspace_id,id),
  action_id text NOT NULL,
  grantor_account_id uuid NOT NULL REFERENCES account(id),
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_until timestamptz,
  CHECK(valid_until IS NULL OR valid_until > valid_from),
  revoked_at timestamptz
);


-- PractitionerProfile; authorization family: profile
CREATE TABLE practitioner_profile (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  person_id uuid NOT NULL REFERENCES person(id),
  profession text NOT NULL,
  specialties text[] NOT NULL DEFAULT '{}',
  age_ranges text[] NOT NULL DEFAULT '{}',
  professional_state text NOT NULL CHECK (professional_state IN ('unverified', 'verified', 'suspended')),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
  UNIQUE(person_id)
);


-- ServiceOffering; authorization family: site
CREATE TABLE service_offering (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  name text NOT NULL,
  category text NOT NULL,
  duration_minutes integer[] NOT NULL CHECK(cardinality(duration_minutes)>0),
  modality text NOT NULL CHECK (modality IN ('in_person', 'online')),
  active boolean NOT NULL DEFAULT true,
  capacity integer NOT NULL DEFAULT 1 CHECK(capacity=1),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0)
);


-- ServiceProviderAssignment; authorization family: site
CREATE TABLE service_provider_assignment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  service_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,service_id) REFERENCES service_offering(workspace_id,id),
  site_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,site_id) REFERENCES site(workspace_id,id),
  membership_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,membership_id) REFERENCES membership(workspace_id,id),
  practitioner_id uuid NOT NULL REFERENCES practitioner_profile(id),
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_until timestamptz,
  CHECK(valid_until IS NULL OR valid_until > valid_from),
  revoked_at timestamptz
);


-- PriceRuleVersion; authorization family: finance
CREATE TABLE price_rule_version (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  service_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,service_id) REFERENCES service_offering(workspace_id,id),
  site_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,site_id) REFERENCES site(workspace_id,id),
  duration_minutes integer NOT NULL CHECK(duration_minutes > 0),
  amount_minor bigint NOT NULL CHECK(amount_minor >= 0),
  currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
  policy_ref text NOT NULL,
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_until timestamptz,
  CHECK(valid_until IS NULL OR valid_until > valid_from),
  state text NOT NULL CHECK (state IN ('draft', 'approved', 'retired')),
  EXCLUDE USING gist (workspace_id WITH =, site_id WITH =, service_id WITH =, duration_minutes WITH =, currency WITH =, tstzrange(valid_from,valid_until,'[)') WITH &&) WHERE (state='approved')
);


-- PatientSubject;

ALTER TABLE person ENABLE ROW LEVEL SECURITY;
ALTER TABLE person FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON person TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE contact_point ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_point FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON contact_point TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE account ENABLE ROW LEVEL SECURITY;
ALTER TABLE account FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON account TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE credential ENABLE ROW LEVEL SECURITY;
ALTER TABLE credential FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON credential TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE auth_challenge ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_challenge FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON auth_challenge TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE session ENABLE ROW LEVEL SECURITY;
ALTER TABLE session FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON session TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE session_rotation ENABLE ROW LEVEL SECURITY;
ALTER TABLE session_rotation FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON session_rotation TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE workspace ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON workspace TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE site ENABLE ROW LEVEL SECURITY;
ALTER TABLE site FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON site TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE membership ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON membership TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE membership_scope ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership_scope FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON membership_scope TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE permission_grant ENABLE ROW LEVEL SECURITY;
ALTER TABLE permission_grant FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON permission_grant TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE practitioner_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE practitioner_profile FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON practitioner_profile TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE service_offering ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_offering FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON service_offering TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE service_provider_assignment ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_provider_assignment FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON service_provider_assignment TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE price_rule_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE price_rule_version FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON price_rule_version TO arama_migration_owner USING (true) WITH CHECK (true);
