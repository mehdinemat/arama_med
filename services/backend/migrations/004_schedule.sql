-- Derived from B05 schema reference; forward-only.
SET LOCAL search_path = arama, arama_ext, pg_catalog;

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


-- ClinicalEncounter;

ALTER TABLE shift_rule ENABLE ROW LEVEL SECURITY;
ALTER TABLE shift_rule FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON shift_rule TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE availability_exception ENABLE ROW LEVEL SECURITY;
ALTER TABLE availability_exception FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON availability_exception TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE private_block ENABLE ROW LEVEL SECURITY;
ALTER TABLE private_block FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON private_block TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE travel_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE travel_policy FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON travel_policy TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE booking_series ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_series FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON booking_series TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE appointment ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointment FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON appointment TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE resource_guard ENABLE ROW LEVEL SECURITY;
ALTER TABLE resource_guard FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON resource_guard TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE occupancy ENABLE ROW LEVEL SECURITY;
ALTER TABLE occupancy FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON occupancy TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE appointment_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointment_event FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON appointment_event TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE attendance_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_event FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON attendance_event TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE booking_request ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_request FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON booking_request TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE booking_decision ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_decision FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON booking_decision TO arama_migration_owner USING (true) WITH CHECK (true);

INSERT INTO resource_guard (practitioner_id) SELECT id FROM practitioner_profile;
INSERT INTO resource_guard (subject_id) SELECT id FROM patient_subject;
CREATE FUNCTION provision_practitioner_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  INSERT INTO arama.resource_guard (practitioner_id) VALUES (NEW.id);
  RETURN NEW;
END $$;
CREATE FUNCTION provision_subject_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  INSERT INTO arama.resource_guard (subject_id) VALUES (NEW.id);
  RETURN NEW;
END $$;
CREATE TRIGGER practitioner_guard_after_insert AFTER INSERT ON practitioner_profile
FOR EACH ROW EXECUTE FUNCTION provision_practitioner_guard();
CREATE TRIGGER subject_guard_after_insert AFTER INSERT ON patient_subject
FOR EACH ROW EXECUTE FUNCTION provision_subject_guard();
