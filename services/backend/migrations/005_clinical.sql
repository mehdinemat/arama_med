-- Derived from B05 schema reference; forward-only.
SET LOCAL search_path = arama, arama_ext, pg_catalog;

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


-- Conversation;

ALTER TABLE clinical_encounter ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinical_encounter FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON clinical_encounter TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE clinical_goal ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinical_goal FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON clinical_goal TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE goal_assessment ENABLE ROW LEVEL SECURITY;
ALTER TABLE goal_assessment FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON goal_assessment TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE clinical_note ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinical_note FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON clinical_note TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE note_revision ENABLE ROW LEVEL SECURITY;
ALTER TABLE note_revision FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON note_revision TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE exercise_definition ENABLE ROW LEVEL SECURITY;
ALTER TABLE exercise_definition FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON exercise_definition TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE exercise_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE exercise_version FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON exercise_version TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE exercise_favorite ENABLE ROW LEVEL SECURITY;
ALTER TABLE exercise_favorite FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON exercise_favorite TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE plan_template ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_template FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON plan_template TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE treatment_plan ENABLE ROW LEVEL SECURITY;
ALTER TABLE treatment_plan FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON treatment_plan TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE plan_revision ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_revision FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON plan_revision TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE prescription_item ENABLE ROW LEVEL SECURITY;
ALTER TABLE prescription_item FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON prescription_item TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE exercise_occurrence ENABLE ROW LEVEL SECURITY;
ALTER TABLE exercise_occurrence FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON exercise_occurrence TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE outcome_record ENABLE ROW LEVEL SECURITY;
ALTER TABLE outcome_record FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON outcome_record TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE outcome_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE outcome_event FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON outcome_event TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE clinical_share_grant ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinical_share_grant FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON clinical_share_grant TO arama_migration_owner USING (true) WITH CHECK (true);
