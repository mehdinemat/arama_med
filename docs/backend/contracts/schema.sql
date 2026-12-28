-- B05 schema reference, PostgreSQL 17. DESIGN ONLY; apply to disposable DB only.
-- No application grants/policies, triggers or procedure implementations yet.
-- All tables FORCE RLS, no policies => fail closed for non-owner runtime.
BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE SCHEMA arama;
REVOKE ALL ON SCHEMA arama FROM PUBLIC;
SET LOCAL search_path = arama, pg_catalog;


-- Person; authorization family: identity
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


-- PatientSubject; authorization family: identity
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


-- ShiftRule; authorization family: schedule
CREATE TABLE shift_rule (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  site_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,site_id) REFERENCES site(workspace_id,id),
  practitioner_id uuid NOT NULL REFERENCES practitioner_profile(id),
  weekday smallint NOT NULL CHECK(weekday BETWEEN 1 AND 7),
  local_start time NOT NULL,
  local_end time NOT NULL CHECK(local_end > local_start),
  effective_from date NOT NULL,
  effective_to date,
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
  CHECK(effective_to IS NULL OR effective_to >= effective_from)
);


-- AvailabilityException; authorization family: schedule
CREATE TABLE availability_exception (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  site_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,site_id) REFERENCES site(workspace_id,id),
  practitioner_id uuid NOT NULL REFERENCES practitioner_profile(id),
  kind text NOT NULL CHECK (kind IN ('break', 'leave', 'override')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK(ends_at>starts_at),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0)
);


-- PrivateBlock; authorization family: private
CREATE TABLE private_block (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  practitioner_id uuid NOT NULL REFERENCES practitioner_profile(id),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK(ends_at > starts_at),
  private_reason text,
  revoked_at timestamptz,
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0)
);


-- TravelPolicy; authorization family: schedule
CREATE TABLE travel_policy (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  site_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,site_id) REFERENCES site(workspace_id,id),
  buffer_minutes integer NOT NULL CHECK(buffer_minutes BETWEEN 0 AND 1440),
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_until timestamptz,
  CHECK(valid_until IS NULL OR valid_until > valid_from),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0)
);


-- BookingSeries; authorization family: schedule
CREATE TABLE booking_series (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  site_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,site_id) REFERENCES site(workspace_id,id),
  record_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,record_id) REFERENCES patient_record(workspace_id,id),
  service_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,service_id) REFERENCES service_offering(workspace_id,id),
  practitioner_id uuid NOT NULL REFERENCES practitioner_profile(id),
  recurrence_kind text NOT NULL CHECK (recurrence_kind IN ('weekly', 'daily', 'biweekly')),
  interval_count integer NOT NULL CHECK(interval_count BETWEEN 1 AND 52),
  occurrence_count integer NOT NULL CHECK(occurrence_count BETWEEN 2 AND 12),
  start_local timestamp NOT NULL,
  timezone text NOT NULL,
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0)
);


-- Appointment; authorization family: schedule
CREATE TABLE appointment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  site_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,site_id) REFERENCES site(workspace_id,id),
  record_id uuid NOT NULL,
  subject_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,record_id,subject_id) REFERENCES patient_record(workspace_id,id,subject_id),
  service_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,service_id) REFERENCES service_offering(workspace_id,id),
  practitioner_id uuid NOT NULL REFERENCES practitioner_profile(id),
  case_id uuid,
  FOREIGN KEY(workspace_id,case_id,record_id) REFERENCES care_case(workspace_id,id,record_id),
  series_id uuid,
  FOREIGN KEY(workspace_id,series_id) REFERENCES booking_series(workspace_id,id),
  series_index integer CHECK(series_index>0),
  service_name_snapshot text NOT NULL,
  modality text NOT NULL CHECK (modality IN ('in_person', 'online')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK(ends_at>starts_at),
  timezone text NOT NULL,
  local_date date NOT NULL,
  state text NOT NULL CHECK (state IN ('scheduled', 'confirmed', 'in_progress', 'completed', 'canceled', 'no_show')),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
  UNIQUE(workspace_id,id,site_id),
  UNIQUE(workspace_id,id,record_id),
  UNIQUE(workspace_id,id,case_id,practitioner_id),
  UNIQUE(series_id,series_index),
  CHECK((series_id IS NULL)=(series_index IS NULL))
);
CREATE INDEX appointment_site_start ON appointment(workspace_id,site_id,starts_at,id);
CREATE INDEX appointment_practitioner_start ON appointment(practitioner_id,starts_at,id);

-- Global capacity guard; authorization family: capacity_internal
CREATE TABLE resource_guard (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  practitioner_id uuid REFERENCES practitioner_profile(id),
  subject_id uuid REFERENCES patient_subject(id),
  CHECK(num_nonnulls(practitioner_id,subject_id)=1),
  UNIQUE(practitioner_id),
  UNIQUE(subject_id)
);


-- Capacity exclusion ledger; authorization family: capacity_internal
CREATE TABLE occupancy (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  guard_id uuid NOT NULL REFERENCES resource_guard(id),
  appointment_id uuid REFERENCES appointment(id),
  private_block_id uuid REFERENCES private_block(id),
  occupied tstzrange NOT NULL CHECK(NOT isempty(occupied) AND lower_inc(occupied) AND NOT upper_inc(occupied) AND NOT lower_inf(occupied) AND NOT upper_inf(occupied)),
  CHECK(num_nonnulls(appointment_id,private_block_id)=1),
  UNIQUE(guard_id,appointment_id),
  UNIQUE(guard_id,private_block_id),
  EXCLUDE USING gist(guard_id WITH =, occupied WITH &&)
);


-- AppointmentEvent; authorization family: schedule
CREATE TABLE appointment_event (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  appointment_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,appointment_id) REFERENCES appointment(workspace_id,id),
  actor_account_id uuid NOT NULL REFERENCES account(id),
  actor_context_id uuid NOT NULL REFERENCES actor_context(id),
  previous_state text,
  next_state text NOT NULL,
  before_snapshot jsonb,
  after_snapshot jsonb,
  reason text,
  revision bigint NOT NULL,
  UNIQUE(appointment_id,revision)
);


-- AttendanceEvent; authorization family: schedule
CREATE TABLE attendance_event (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  appointment_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,appointment_id) REFERENCES appointment(workspace_id,id),
  actor_account_id uuid NOT NULL REFERENCES account(id),
  actor_context_id uuid NOT NULL REFERENCES actor_context(id),
  kind text NOT NULL CHECK (kind IN ('arrived', 'arrival_corrected')),
  effective_at timestamptz NOT NULL,
  reason text
);


-- BookingRequest; authorization family: schedule
CREATE TABLE booking_request (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  site_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,site_id) REFERENCES site(workspace_id,id),
  record_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,record_id) REFERENCES patient_record(workspace_id,id),
  service_id uuid,
  FOREIGN KEY(workspace_id,service_id) REFERENCES service_offering(workspace_id,id),
  appointment_id uuid,
  FOREIGN KEY(workspace_id,appointment_id,record_id) REFERENCES appointment(workspace_id,id,record_id),
  initiator_id uuid NOT NULL REFERENCES account(id),
  kind text NOT NULL CHECK (kind IN ('new', 'reschedule', 'cancel')),
  state text NOT NULL CHECK (state IN ('pending', 'approved', 'rejected', 'withdrawn', 'expired')),
  desired_windows jsonb NOT NULL CHECK(jsonb_typeof(desired_windows)='array'),
  base_revision bigint,
  reason text,
  expires_at timestamptz,
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
  CHECK ((kind='new')=(appointment_id IS NULL)),
  CHECK(kind<>'new' OR service_id IS NOT NULL),
  CHECK ((appointment_id IS NULL)=(base_revision IS NULL))
);


CREATE UNIQUE INDEX booking_request_single_pending ON booking_request(appointment_id) WHERE state='pending' AND appointment_id IS NOT NULL;

-- BookingDecision; authorization family: schedule
CREATE TABLE booking_decision (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  request_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,request_id) REFERENCES booking_request(workspace_id,id),
  result_appointment_id uuid,
  FOREIGN KEY(workspace_id,result_appointment_id) REFERENCES appointment(workspace_id,id),
  actor_account_id uuid NOT NULL REFERENCES account(id),
  actor_context_id uuid NOT NULL REFERENCES actor_context(id),
  decision text NOT NULL CHECK (decision IN ('approved', 'rejected', 'withdrawn', 'expired')),
  reason text,
  result_revision bigint,
  UNIQUE(request_id)
);


-- ClinicalEncounter; authorization family: clinical
CREATE TABLE clinical_encounter (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  appointment_id uuid NOT NULL,
  case_id uuid NOT NULL,
  practitioner_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,appointment_id,case_id,practitioner_id) REFERENCES appointment(workspace_id,id,case_id,practitioner_id),
  state text NOT NULL CHECK (state IN ('in_progress', 'completed')),
  started_at timestamptz NOT NULL,
  completed_at timestamptz,
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
  UNIQUE(appointment_id),
  UNIQUE(workspace_id,id,case_id),
  CHECK((state='completed')=(completed_at IS NOT NULL)),
  CHECK(completed_at IS NULL OR completed_at>=started_at)
);
CREATE UNIQUE INDEX encounter_one_active_practitioner ON clinical_encounter(practitioner_id) WHERE state='in_progress';

-- ClinicalGoal; authorization family: clinical
CREATE TABLE clinical_goal (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  case_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,case_id) REFERENCES care_case(workspace_id,id),
  actor_account_id uuid NOT NULL REFERENCES account(id),
  title text NOT NULL,
  target text NOT NULL,
  state text NOT NULL CHECK (state IN ('active', 'achieved', 'ended')),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0)
);


-- GoalAssessment; authorization family: clinical
CREATE TABLE goal_assessment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  goal_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,goal_id) REFERENCES clinical_goal(workspace_id,id),
  actor_account_id uuid NOT NULL REFERENCES account(id),
  actor_context_id uuid NOT NULL REFERENCES actor_context(id),
  observation text NOT NULL,
  stage text NOT NULL,
  assessed_at timestamptz NOT NULL
);


-- ClinicalNote; authorization family: note
CREATE TABLE clinical_note (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  case_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,case_id) REFERENCES care_case(workspace_id,id),
  encounter_id uuid,
  FOREIGN KEY(workspace_id,encounter_id,case_id) REFERENCES clinical_encounter(workspace_id,id,case_id),
  author_id uuid NOT NULL REFERENCES account(id),
  current_version integer NOT NULL CHECK(current_version>0),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0)
);


-- NoteRevision; authorization family: note
CREATE TABLE note_revision (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  note_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,note_id) REFERENCES clinical_note(workspace_id,id),
  version integer NOT NULL CHECK(version>0),
  body text NOT NULL,
  actor_account_id uuid NOT NULL REFERENCES account(id),
  actor_context_id uuid NOT NULL REFERENCES actor_context(id),
  reason text,
  UNIQUE(note_id,version)
);


ALTER TABLE clinical_note ADD CONSTRAINT note_current_revision_fk FOREIGN KEY(id,current_version) REFERENCES note_revision(note_id,version) DEFERRABLE INITIALLY DEFERRED;

-- ExerciseDefinition; authorization family: exercise
CREATE TABLE exercise_definition (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  namespace text NOT NULL CHECK (namespace IN ('system', 'clinician', 'workspace')),
  owner_id uuid REFERENCES account(id),
  workspace_id uuid REFERENCES workspace(id),
  category text NOT NULL,
  state text NOT NULL CHECK (state IN ('active', 'archived')),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
  CHECK((namespace='system' AND owner_id IS NULL AND workspace_id IS NULL) OR (namespace='clinician' AND owner_id IS NOT NULL AND workspace_id IS NULL) OR (namespace='workspace' AND workspace_id IS NOT NULL))
);


-- ExerciseVersion; authorization family: exercise
CREATE TABLE exercise_version (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  exercise_id uuid NOT NULL REFERENCES exercise_definition(id),
  version integer NOT NULL CHECK(version>0),
  title text NOT NULL,
  instructions text NOT NULL,
  difficulty text,
  age_min_months integer CHECK(age_min_months>=0),
  age_max_months integer CHECK(age_max_months>=age_min_months),
  default_dose jsonb NOT NULL,
  approval_state text NOT NULL CHECK (approval_state IN ('draft', 'private', 'approved', 'retired')),
  UNIQUE(exercise_id,version)
);


-- ExerciseFavorite; authorization family: self
CREATE TABLE exercise_favorite (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  account_id uuid NOT NULL REFERENCES account(id),
  exercise_id uuid NOT NULL REFERENCES exercise_definition(id),
  UNIQUE(account_id,exercise_id)
);


-- PlanTemplate (P1); authorization family: self
CREATE TABLE plan_template (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  owner_id uuid NOT NULL REFERENCES account(id),
  title text NOT NULL,
  sanitized_items jsonb NOT NULL,
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0)
);


-- TreatmentPlan; authorization family: clinical
CREATE TABLE treatment_plan (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  case_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,case_id) REFERENCES care_case(workspace_id,id),
  owner_id uuid NOT NULL REFERENCES account(id),
  title text NOT NULL,
  state text NOT NULL CHECK (state IN ('draft', 'active', 'ended')),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
  UNIQUE(workspace_id,id,case_id)
);


-- PlanRevision; authorization family: published
CREATE TABLE plan_revision (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  plan_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,plan_id) REFERENCES treatment_plan(workspace_id,id),
  version integer NOT NULL CHECK(version>0),
  title_snapshot text NOT NULL,
  effective_from date NOT NULL,
  effective_to date NOT NULL CHECK(effective_to>=effective_from),
  timezone text NOT NULL,
  author_id uuid NOT NULL REFERENCES account(id),
  state text NOT NULL CHECK (state IN ('draft', 'published', 'discarded', 'ended', 'superseded')),
  published_at timestamptz,
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
  UNIQUE(plan_id,version),
  CHECK((state IN ('published','ended','superseded'))=(published_at IS NOT NULL))
);


-- PrescriptionItem; authorization family: published
CREATE TABLE prescription_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  plan_revision_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,plan_revision_id) REFERENCES plan_revision(workspace_id,id),
  exercise_version_id uuid NOT NULL REFERENCES exercise_version(id),
  ordinal integer NOT NULL CHECK(ordinal>=0),
  weekdays smallint[] NOT NULL CHECK(cardinality(weekdays)>0 AND weekdays <@ ARRAY[1,2,3,4,5,6,7]::smallint[]),
  dose jsonb NOT NULL,
  instructions text,
  UNIQUE(plan_revision_id,ordinal),
  UNIQUE(workspace_id,id,plan_revision_id)
);


-- ExerciseOccurrence; authorization family: published
CREATE TABLE exercise_occurrence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  plan_revision_id uuid NOT NULL,
  item_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,item_id,plan_revision_id) REFERENCES prescription_item(workspace_id,id,plan_revision_id),
  scheduled_date date NOT NULL,
  state text NOT NULL CHECK (state IN ('eligible', 'superseded')),
  snapshot jsonb NOT NULL,
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
  UNIQUE(plan_revision_id,item_id,scheduled_date)
);


-- OutcomeRecord; authorization family: outcome
CREATE TABLE outcome_record (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  occurrence_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,occurrence_id) REFERENCES exercise_occurrence(workspace_id,id),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
  UNIQUE(occurrence_id),
  UNIQUE(workspace_id,id,occurrence_id)
);


-- OutcomeEvent; authorization family: outcome
CREATE TABLE outcome_event (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  outcome_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,outcome_id) REFERENCES outcome_record(workspace_id,id),
  version bigint NOT NULL CHECK(version>0),
  result text NOT NULL CHECK (result IN ('independent', 'assisted', 'partial', 'not_done', 'unable')),
  actor_account_id uuid NOT NULL REFERENCES account(id),
  actor_context_id uuid NOT NULL REFERENCES actor_context(id),
  reporter_kind text NOT NULL CHECK (reporter_kind IN ('patient', 'caregiver', 'practitioner')),
  activity_date date NOT NULL,
  feedback text,
  amendment_reason text,
  UNIQUE(outcome_id,version),
  CHECK(version=1 OR amendment_reason IS NOT NULL)
);


ALTER TABLE outcome_record ADD CONSTRAINT outcome_current_event_fk FOREIGN KEY(id,revision) REFERENCES outcome_event(outcome_id,version) DEFERRABLE INITIALLY DEFERRED;

-- ClinicalShareGrant; authorization family: share
CREATE TABLE clinical_share_grant (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  case_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,case_id) REFERENCES care_case(workspace_id,id),
  note_revision_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,note_revision_id) REFERENCES note_revision(workspace_id,id),
  patient_grant_id uuid REFERENCES patient_access_grant(id),
  team_assignment_id uuid,
  FOREIGN KEY(workspace_id,team_assignment_id) REFERENCES care_team_assignment(workspace_id,id),
  shared_excerpt text NOT NULL,
  actor_account_id uuid NOT NULL REFERENCES account(id),
  actor_context_id uuid NOT NULL REFERENCES actor_context(id),
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_until timestamptz,
  CHECK(valid_until IS NULL OR valid_until > valid_from),
  revoked_at timestamptz,
  CHECK(num_nonnulls(patient_grant_id,team_assignment_id)=1)
);


-- Conversation; authorization family: conversation
CREATE TABLE conversation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  case_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,case_id) REFERENCES care_case(workspace_id,id),
  purpose text NOT NULL,
  state text NOT NULL CHECK (state IN ('active', 'closed')),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0)
);


-- ConversationParticipant; authorization family: conversation
CREATE TABLE conversation_participant (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  conversation_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,conversation_id) REFERENCES conversation(workspace_id,id),
  account_id uuid NOT NULL REFERENCES account(id),
  patient_grant_id uuid REFERENCES patient_access_grant(id),
  team_assignment_id uuid,
  FOREIGN KEY(workspace_id,team_assignment_id) REFERENCES care_team_assignment(workspace_id,id),
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_until timestamptz,
  CHECK(valid_until IS NULL OR valid_until > valid_from),
  revoked_at timestamptz,
  CHECK(num_nonnulls(patient_grant_id,team_assignment_id)=1)
);


-- Message; authorization family: conversation
CREATE TABLE message (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  conversation_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,conversation_id) REFERENCES conversation(workspace_id,id),
  sender_id uuid NOT NULL REFERENCES account(id),
  sender_context_id uuid NOT NULL REFERENCES actor_context(id),
  kind text NOT NULL CHECK (kind IN ('text', 'media', 'system')),
  body text
);
CREATE INDEX message_page ON message(workspace_id,conversation_id,created_at,id);

-- MessageReceipt; authorization family: conversation
CREATE TABLE message_receipt (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  message_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,message_id) REFERENCES message(workspace_id,id),
  recipient_id uuid NOT NULL REFERENCES account(id),
  delivered_at timestamptz,
  read_at timestamptz,
  UNIQUE(message_id,recipient_id)
);


-- FollowUpTask; authorization family: clinical
CREATE TABLE followup_task (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  case_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,case_id) REFERENCES care_case(workspace_id,id),
  assignment_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,assignment_id) REFERENCES care_team_assignment(workspace_id,id),
  source_kind text NOT NULL,
  source_id uuid NOT NULL,
  due_at timestamptz NOT NULL,
  state text NOT NULL CHECK (state IN ('pending', 'reviewed', 'completed', 'dismissed')),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0)
);


-- Reminder; authorization family: reminder
CREATE TABLE reminder (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  creator_id uuid NOT NULL REFERENCES account(id),
  workspace_id uuid REFERENCES workspace(id),
  appointment_id uuid REFERENCES appointment(id),
  plan_id uuid REFERENCES treatment_plan(id),
  scheduled_at timestamptz NOT NULL,
  timezone text NOT NULL,
  state text NOT NULL CHECK (state IN ('scheduled', 'cancelled', 'delivered', 'failed')),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
  CHECK(num_nonnulls(appointment_id,plan_id)<=1)
);


-- Attachment; authorization family: asset
CREATE TABLE attachment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  uploader_id uuid NOT NULL REFERENCES account(id),
  storage_key text NOT NULL UNIQUE,
  intent_workspace_id uuid REFERENCES workspace(id),
  intent_kind text NOT NULL CHECK(intent_kind IN ('conversation','note_revision','message','exercise_version','prescription_item','record')),
  intent_source_id uuid NOT NULL,
  upload_expires_at timestamptz NOT NULL,
  expected_bytes bigint NOT NULL CHECK(expected_bytes>0),
  detected_mime text,
  checksum bytea,
  state text NOT NULL CHECK (state IN ('pending', 'accepted', 'rejected', 'revoked')),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0)
);


-- AttachmentLink; authorization family: asset_link
CREATE TABLE attachment_link (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  attachment_id uuid NOT NULL REFERENCES attachment(id),
  workspace_id uuid REFERENCES workspace(id),
  linked_by uuid NOT NULL REFERENCES account(id),
  note_revision_id uuid REFERENCES note_revision(id),
  message_id uuid REFERENCES message(id),
  exercise_version_id uuid REFERENCES exercise_version(id),
  prescription_item_id uuid REFERENCES prescription_item(id),
  record_id uuid REFERENCES patient_record(id),
  FOREIGN KEY(workspace_id,note_revision_id) REFERENCES note_revision(workspace_id,id),
  FOREIGN KEY(workspace_id,message_id) REFERENCES message(workspace_id,id),
  FOREIGN KEY(workspace_id,prescription_item_id) REFERENCES prescription_item(workspace_id,id),
  FOREIGN KEY(workspace_id,record_id) REFERENCES patient_record(workspace_id,id),
  CHECK(num_nonnulls(note_revision_id,message_id,exercise_version_id,prescription_item_id,record_id)=1),
  CHECK(workspace_id IS NOT NULL OR exercise_version_id IS NOT NULL),
  revoked_at timestamptz
);


-- NotificationPreference; authorization family: self
CREATE TABLE notification_preference (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  account_id uuid NOT NULL REFERENCES account(id),
  event_type text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('in_app', 'push', 'sms')),
  enabled boolean NOT NULL,
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
  UNIQUE(account_id,event_type,channel)
);


-- Notification; authorization family: self
CREATE TABLE notification (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  recipient_id uuid NOT NULL REFERENCES account(id),
  event_id uuid NOT NULL,
  category text NOT NULL,
  resource_id uuid NOT NULL,
  read_at timestamptz,
  UNIQUE(event_id,recipient_id,category)
);


-- DeliveryAttempt; authorization family: worker
CREATE TABLE delivery_attempt (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  notification_id uuid REFERENCES notification(id),
  message_id uuid REFERENCES message(id),
  channel text NOT NULL CHECK (channel IN ('in_app', 'push', 'sms')),
  attempt_no integer NOT NULL CHECK(attempt_no>0),
  state text NOT NULL,
  provider_ref text,
  CHECK(num_nonnulls(notification_id,message_id)=1),
  UNIQUE(notification_id,channel,attempt_no),
  UNIQUE(message_id,channel,attempt_no)
);


-- PriceQuote; authorization family: finance
CREATE TABLE price_quote (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  site_id uuid NOT NULL,
  price_version_id uuid NOT NULL,
  service_id uuid NOT NULL,
  actor_account_id uuid NOT NULL REFERENCES account(id),
  duration_minutes integer NOT NULL CHECK(duration_minutes > 0),
  currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
  base_minor bigint NOT NULL CHECK(base_minor>=0),
  discount_minor bigint NOT NULL CHECK(discount_minor>=0 AND discount_minor<=base_minor),
  expires_at timestamptz NOT NULL,
  FOREIGN KEY(workspace_id,site_id) REFERENCES site(workspace_id,id),
  FOREIGN KEY(workspace_id,price_version_id) REFERENCES price_rule_version(workspace_id,id),
  FOREIGN KEY(workspace_id,service_id) REFERENCES service_offering(workspace_id,id),
  UNIQUE(workspace_id,id)
);

-- VisitCharge; authorization family: finance
CREATE TABLE visit_charge (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  appointment_id uuid NOT NULL,
  site_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,appointment_id,site_id) REFERENCES appointment(workspace_id,id,site_id),
  price_version_id uuid,
  FOREIGN KEY(workspace_id,price_version_id) REFERENCES price_rule_version(workspace_id,id),
  currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
  service_name_snapshot text NOT NULL,
  duration_minutes_snapshot integer NOT NULL CHECK(duration_minutes_snapshot>0),
  base_minor bigint CHECK(base_minor>=0),
  discount_minor bigint CHECK(discount_minor>=0 AND discount_minor<=base_minor),
  state text NOT NULL CHECK (state IN ('needs_policy', 'assessed', 'void')),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
  UNIQUE(appointment_id),
  UNIQUE(workspace_id,id,site_id,currency),
  CHECK(state='needs_policy' OR (base_minor IS NOT NULL AND discount_minor IS NOT NULL AND price_version_id IS NOT NULL))
);


-- ChargeAdjustment; authorization family: finance
CREATE TABLE charge_adjustment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  charge_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,charge_id) REFERENCES visit_charge(workspace_id,id),
  delta_minor bigint NOT NULL CHECK(delta_minor<>0),
  kind text NOT NULL,
  reason text NOT NULL,
  policy_ref text NOT NULL,
  actor_account_id uuid NOT NULL REFERENCES account(id)
);


-- CashDay; authorization family: finance
CREATE TABLE cash_day (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  site_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,site_id) REFERENCES site(workspace_id,id),
  business_date date NOT NULL,
  timezone text NOT NULL,
  currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
  state text NOT NULL CHECK (state IN ('open', 'closed')),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
  UNIQUE(site_id,business_date,currency),
  UNIQUE(workspace_id,id,site_id,currency)
);


-- OperationRecord; authorization family: operations
CREATE TABLE operation_record (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  account_id uuid NOT NULL REFERENCES account(id),
  context_key text NOT NULL,
  command_kind text NOT NULL,
  client_key uuid NOT NULL,
  request_digest bytea NOT NULL,
  state text NOT NULL CHECK (state IN ('claimed', 'committed')),
  result_resource_id uuid,
  result_revision bigint,
  committed_at timestamptz,
  UNIQUE(account_id,context_key,command_kind,client_key)
);


-- MoneyMovement; authorization family: finance
CREATE TABLE money_movement (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  site_id uuid NOT NULL,
  currency char(3) NOT NULL,
  charge_id uuid NOT NULL,
  cash_day_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,charge_id,site_id,currency) REFERENCES visit_charge(workspace_id,id,site_id,currency),
  FOREIGN KEY(workspace_id,cash_day_id,site_id,currency) REFERENCES cash_day(workspace_id,id,site_id,currency),
  operation_record_id uuid NOT NULL REFERENCES operation_record(id),
  original_movement_id uuid,
  FOREIGN KEY(workspace_id,original_movement_id) REFERENCES money_movement(workspace_id,id),
  amount_minor bigint NOT NULL CHECK(amount_minor<>0),
  kind text NOT NULL CHECK (kind IN ('payment', 'refund', 'receipt_correction')),
  method text NOT NULL CHECK (method IN ('cash', 'card_terminal')),
  reason text,
  actor_account_id uuid NOT NULL REFERENCES account(id),
  actor_context_id uuid NOT NULL REFERENCES actor_context(id),
  occurred_at timestamptz NOT NULL,
  UNIQUE(operation_record_id),
  UNIQUE(workspace_id,id,charge_id,currency),
  CHECK((kind='payment' AND amount_minor>0 AND original_movement_id IS NULL) OR (kind='refund' AND amount_minor<0 AND reason IS NOT NULL) OR (kind='receipt_correction' AND reason IS NOT NULL AND original_movement_id IS NOT NULL))
);
CREATE INDEX movement_day ON money_movement(workspace_id,cash_day_id,method);
CREATE INDEX movement_charge ON money_movement(workspace_id,charge_id);

-- RefundAllocation; authorization family: finance
CREATE TABLE refund_allocation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  refund_id uuid NOT NULL,
  original_receipt_id uuid NOT NULL,
  charge_id uuid NOT NULL,
  currency char(3) NOT NULL,
  FOREIGN KEY(workspace_id,refund_id,charge_id,currency) REFERENCES money_movement(workspace_id,id,charge_id,currency),
  FOREIGN KEY(workspace_id,original_receipt_id,charge_id,currency) REFERENCES money_movement(workspace_id,id,charge_id,currency),
  amount_minor bigint NOT NULL CHECK(amount_minor>0),
  UNIQUE(refund_id,original_receipt_id),
  CHECK(refund_id<>original_receipt_id)
);


-- Receipt; authorization family: finance
CREATE TABLE receipt (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  movement_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,movement_id) REFERENCES money_movement(workspace_id,id),
  site_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,site_id) REFERENCES site(workspace_id,id),
  receipt_number text NOT NULL,
  snapshot jsonb NOT NULL,
  issued_by uuid NOT NULL REFERENCES account(id),
  UNIQUE(movement_id),
  UNIQUE(workspace_id,site_id,receipt_number)
);


-- CashClosure; authorization family: finance
CREATE TABLE cash_closure (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  cash_day_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,cash_day_id) REFERENCES cash_day(workspace_id,id),
  final_revision bigint NOT NULL,
  expected_cash_minor bigint NOT NULL,
  actual_cash_minor bigint NOT NULL CHECK(actual_cash_minor>=0),
  expected_card_minor bigint NOT NULL,
  actual_card_minor bigint NOT NULL CHECK(actual_card_minor>=0),
  reason text,
  actor_account_id uuid NOT NULL REFERENCES account(id),
  actor_context_id uuid NOT NULL REFERENCES actor_context(id),
  UNIQUE(cash_day_id),
  CHECK((expected_cash_minor=actual_cash_minor AND expected_card_minor=actual_card_minor) OR reason IS NOT NULL)
);


-- DomainEvent; authorization family: worker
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


ALTER TABLE person ENABLE ROW LEVEL SECURITY;
ALTER TABLE person FORCE ROW LEVEL SECURITY;

ALTER TABLE contact_point ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_point FORCE ROW LEVEL SECURITY;

ALTER TABLE account ENABLE ROW LEVEL SECURITY;
ALTER TABLE account FORCE ROW LEVEL SECURITY;

ALTER TABLE credential ENABLE ROW LEVEL SECURITY;
ALTER TABLE credential FORCE ROW LEVEL SECURITY;

ALTER TABLE auth_challenge ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_challenge FORCE ROW LEVEL SECURITY;

ALTER TABLE session ENABLE ROW LEVEL SECURITY;
ALTER TABLE session FORCE ROW LEVEL SECURITY;

ALTER TABLE session_rotation ENABLE ROW LEVEL SECURITY;
ALTER TABLE session_rotation FORCE ROW LEVEL SECURITY;

ALTER TABLE workspace ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace FORCE ROW LEVEL SECURITY;

ALTER TABLE site ENABLE ROW LEVEL SECURITY;
ALTER TABLE site FORCE ROW LEVEL SECURITY;

ALTER TABLE membership ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership FORCE ROW LEVEL SECURITY;

ALTER TABLE membership_scope ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership_scope FORCE ROW LEVEL SECURITY;

ALTER TABLE permission_grant ENABLE ROW LEVEL SECURITY;
ALTER TABLE permission_grant FORCE ROW LEVEL SECURITY;

ALTER TABLE practitioner_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE practitioner_profile FORCE ROW LEVEL SECURITY;

ALTER TABLE service_offering ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_offering FORCE ROW LEVEL SECURITY;

ALTER TABLE service_provider_assignment ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_provider_assignment FORCE ROW LEVEL SECURITY;

ALTER TABLE price_rule_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE price_rule_version FORCE ROW LEVEL SECURITY;

ALTER TABLE patient_subject ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_subject FORCE ROW LEVEL SECURITY;

ALTER TABLE patient_record ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_record FORCE ROW LEVEL SECURITY;

ALTER TABLE patient_site_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_site_access FORCE ROW LEVEL SECURITY;

ALTER TABLE patient_access_grant ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_access_grant FORCE ROW LEVEL SECURITY;

ALTER TABLE patient_grant_scope ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_grant_scope FORCE ROW LEVEL SECURITY;

ALTER TABLE invitation ENABLE ROW LEVEL SECURITY;
ALTER TABLE invitation FORCE ROW LEVEL SECURITY;

ALTER TABLE identity_link_review ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity_link_review FORCE ROW LEVEL SECURITY;

ALTER TABLE care_case ENABLE ROW LEVEL SECURITY;
ALTER TABLE care_case FORCE ROW LEVEL SECURITY;

ALTER TABLE care_team_assignment ENABLE ROW LEVEL SECURITY;
ALTER TABLE care_team_assignment FORCE ROW LEVEL SECURITY;

ALTER TABLE shift_rule ENABLE ROW LEVEL SECURITY;
ALTER TABLE shift_rule FORCE ROW LEVEL SECURITY;

ALTER TABLE availability_exception ENABLE ROW LEVEL SECURITY;
ALTER TABLE availability_exception FORCE ROW LEVEL SECURITY;

ALTER TABLE private_block ENABLE ROW LEVEL SECURITY;
ALTER TABLE private_block FORCE ROW LEVEL SECURITY;

ALTER TABLE travel_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE travel_policy FORCE ROW LEVEL SECURITY;

ALTER TABLE booking_series ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_series FORCE ROW LEVEL SECURITY;

ALTER TABLE appointment ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointment FORCE ROW LEVEL SECURITY;

ALTER TABLE resource_guard ENABLE ROW LEVEL SECURITY;
ALTER TABLE resource_guard FORCE ROW LEVEL SECURITY;

ALTER TABLE occupancy ENABLE ROW LEVEL SECURITY;
ALTER TABLE occupancy FORCE ROW LEVEL SECURITY;

ALTER TABLE appointment_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointment_event FORCE ROW LEVEL SECURITY;

ALTER TABLE attendance_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_event FORCE ROW LEVEL SECURITY;

ALTER TABLE booking_request ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_request FORCE ROW LEVEL SECURITY;

ALTER TABLE booking_decision ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_decision FORCE ROW LEVEL SECURITY;

ALTER TABLE clinical_encounter ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinical_encounter FORCE ROW LEVEL SECURITY;

ALTER TABLE clinical_goal ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinical_goal FORCE ROW LEVEL SECURITY;

ALTER TABLE goal_assessment ENABLE ROW LEVEL SECURITY;
ALTER TABLE goal_assessment FORCE ROW LEVEL SECURITY;

ALTER TABLE clinical_note ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinical_note FORCE ROW LEVEL SECURITY;

ALTER TABLE note_revision ENABLE ROW LEVEL SECURITY;
ALTER TABLE note_revision FORCE ROW LEVEL SECURITY;

ALTER TABLE exercise_definition ENABLE ROW LEVEL SECURITY;
ALTER TABLE exercise_definition FORCE ROW LEVEL SECURITY;

ALTER TABLE exercise_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE exercise_version FORCE ROW LEVEL SECURITY;

ALTER TABLE exercise_favorite ENABLE ROW LEVEL SECURITY;
ALTER TABLE exercise_favorite FORCE ROW LEVEL SECURITY;

ALTER TABLE plan_template ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_template FORCE ROW LEVEL SECURITY;

ALTER TABLE treatment_plan ENABLE ROW LEVEL SECURITY;
ALTER TABLE treatment_plan FORCE ROW LEVEL SECURITY;

ALTER TABLE plan_revision ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_revision FORCE ROW LEVEL SECURITY;

ALTER TABLE prescription_item ENABLE ROW LEVEL SECURITY;
ALTER TABLE prescription_item FORCE ROW LEVEL SECURITY;

ALTER TABLE exercise_occurrence ENABLE ROW LEVEL SECURITY;
ALTER TABLE exercise_occurrence FORCE ROW LEVEL SECURITY;

ALTER TABLE outcome_record ENABLE ROW LEVEL SECURITY;
ALTER TABLE outcome_record FORCE ROW LEVEL SECURITY;

ALTER TABLE outcome_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE outcome_event FORCE ROW LEVEL SECURITY;

ALTER TABLE clinical_share_grant ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinical_share_grant FORCE ROW LEVEL SECURITY;

ALTER TABLE conversation ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversation FORCE ROW LEVEL SECURITY;

ALTER TABLE conversation_participant ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversation_participant FORCE ROW LEVEL SECURITY;

ALTER TABLE message ENABLE ROW LEVEL SECURITY;
ALTER TABLE message FORCE ROW LEVEL SECURITY;

ALTER TABLE message_receipt ENABLE ROW LEVEL SECURITY;
ALTER TABLE message_receipt FORCE ROW LEVEL SECURITY;

ALTER TABLE followup_task ENABLE ROW LEVEL SECURITY;
ALTER TABLE followup_task FORCE ROW LEVEL SECURITY;

ALTER TABLE reminder ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminder FORCE ROW LEVEL SECURITY;

ALTER TABLE attachment ENABLE ROW LEVEL SECURITY;
ALTER TABLE attachment FORCE ROW LEVEL SECURITY;

ALTER TABLE attachment_link ENABLE ROW LEVEL SECURITY;
ALTER TABLE attachment_link FORCE ROW LEVEL SECURITY;

ALTER TABLE notification_preference ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_preference FORCE ROW LEVEL SECURITY;

ALTER TABLE notification ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification FORCE ROW LEVEL SECURITY;

ALTER TABLE delivery_attempt ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery_attempt FORCE ROW LEVEL SECURITY;

ALTER TABLE visit_charge ENABLE ROW LEVEL SECURITY;
ALTER TABLE visit_charge FORCE ROW LEVEL SECURITY;

ALTER TABLE charge_adjustment ENABLE ROW LEVEL SECURITY;
ALTER TABLE charge_adjustment FORCE ROW LEVEL SECURITY;

ALTER TABLE cash_day ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_day FORCE ROW LEVEL SECURITY;

ALTER TABLE operation_record ENABLE ROW LEVEL SECURITY;
ALTER TABLE operation_record FORCE ROW LEVEL SECURITY;

ALTER TABLE money_movement ENABLE ROW LEVEL SECURITY;
ALTER TABLE money_movement FORCE ROW LEVEL SECURITY;

ALTER TABLE refund_allocation ENABLE ROW LEVEL SECURITY;
ALTER TABLE refund_allocation FORCE ROW LEVEL SECURITY;

ALTER TABLE receipt ENABLE ROW LEVEL SECURITY;
ALTER TABLE receipt FORCE ROW LEVEL SECURITY;

ALTER TABLE cash_closure ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_closure FORCE ROW LEVEL SECURITY;

ALTER TABLE domain_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE domain_event FORCE ROW LEVEL SECURITY;

ALTER TABLE outbox_job ENABLE ROW LEVEL SECURITY;
ALTER TABLE outbox_job FORCE ROW LEVEL SECURITY;

ALTER TABLE audit_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_event FORCE ROW LEVEL SECURITY;

ALTER TABLE client_sync_checkpoint ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_sync_checkpoint FORCE ROW LEVEL SECURITY;

ALTER TABLE export_job ENABLE ROW LEVEL SECURITY;
ALTER TABLE export_job FORCE ROW LEVEL SECURITY;

ALTER TABLE actor_context ENABLE ROW LEVEL SECURITY;
ALTER TABLE actor_context FORCE ROW LEVEL SECURITY;
ALTER TABLE price_quote ENABLE ROW LEVEL SECURITY;
ALTER TABLE price_quote FORCE ROW LEVEL SECURITY;

REVOKE ALL ON ALL TABLES IN SCHEMA arama FROM PUBLIC;
COMMIT;
